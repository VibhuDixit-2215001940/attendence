import asyncio
import traceback
from datetime import datetime

from app.config import settings
from app.database import sql_db
from app.services.graph import graph_client
from app.utils.helpers import ist_now, ist_today, ist_yesterday

# Overlap window must exceed the crawl interval so pulses are never missed.
CRAWL_INTERVAL_SECONDS = 360  # 6 minutes
SIGNIN_LOOKBACK_MINUTES = 45


def _refresh_device_registry() -> int:
    """Pull Intune managedDevices and upsert(+prune) device_registry + user serials."""
    catalog = graph_client.fetch_managed_devices_catalog()
    by_aad = catalog.get("by_aad_device_id") or {}
    by_upn = catalog.get("by_upn") or {}
    synced = sql_db.sync_device_registry(by_aad, prune_missing=True) if by_aad else 0
    # Keep users.device_serial_number aligned when hardware is reassigned
    if by_upn:
        session = sql_db.get_session()
        try:
            from app.database import UserModel
            for u in session.query(UserModel).all():
                email = (u.email or "").strip().lower()
                if not email:
                    continue
                label = by_upn.get(email)
                if label and u.device_serial_number != label:
                    u.device_serial_number = label
            session.commit()
        except Exception as e:
            session.rollback()
            print(f"[Crawler] user serial refresh failed: {e}", flush=True)
        finally:
            session.close()
    return synced


def _run_incremental_sync() -> dict:
    """Blocking Graph delta + recent sign-in sync + Intune device registry refresh."""
    devices_synced = 0
    try:
        devices_synced = _refresh_device_registry()
    except Exception as e:
        print(f"[Crawler] Device registry refresh failed (continuing): {e}", flush=True)

    delta_res = graph_client.sync_delta_users(sql_db)
    recent_logs = graph_client.fetch_smart_attendance_logs(since_minutes=SIGNIN_LOOKBACK_MINUTES)
    updated_days = 0
    if recent_logs:
        updated_days = sql_db.save_live_sign_in_logs(recent_logs, replace_demo=False)
    return {
        "delta": delta_res,
        "pulses": len(recent_logs or []),
        "updated_user_days": updated_days,
        "devices_synced": devices_synced,
    }


def _run_midnight_settlement(settle_date: str) -> dict:
    """Last Graph pull for the concluding IST day, then finalize calendar rows."""
    logs = graph_client.fetch_smart_attendance_logs(target_date_str=settle_date)
    updated = 0
    if logs:
        updated = sql_db.save_live_sign_in_logs(logs, replace_demo=False)
    settled = sql_db.finalize_daily_attendance(settle_date)
    return {"date": settle_date, "pulses": len(logs or []), "updated": updated, "settled": settled}


async def scheduled_delta_crawler_job():
    """
    Background crawler daemon that:
    1. Syncs live telemetry on boot and initializes Graph Delta tokens.
    2. Runs incremental delta user sync + live sign-in telemetry every 6 minutes.
    3. On IST midnight roll, pulls the concluding day once more and finalizes EOD.
    """
    await asyncio.sleep(2)
    last_settled_date = ist_today()
    loop = asyncio.get_running_loop()

    print(
        f"[Crawler] Starting | IST now={ist_now().strftime('%Y-%m-%d %H:%M:%S')} "
        f"| interval={CRAWL_INTERVAL_SECONDS}s | lookback={SIGNIN_LOOKBACK_MINUTES}m "
        f"| azure_configured={bool(settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET)}",
        flush=True,
    )

    if settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET:
        try:
            # Prefer a fast incremental sync on boot (full day pull is slow and blocks the loop).
            boot = await loop.run_in_executor(None, _run_incremental_sync)
            print(
                f"[Crawler Boot] Incremental sync complete: pulses={boot['pulses']} "
                f"updated_days={boot['updated_user_days']} delta_mode={boot['delta'].get('mode')}",
                flush=True,
            )

            yesterday_str = ist_yesterday()
            if yesterday_str < ist_today():
                settled = await loop.run_in_executor(
                    None, sql_db.finalize_daily_attendance, yesterday_str
                )
                if settled > 0:
                    print(
                        f"[Crawler Boot] Nightly settlement verified for {yesterday_str}: "
                        f"{settled} employee records sealed.",
                        flush=True,
                    )
        except Exception as e:
            print(f"[Crawler Boot Error]: {e}", flush=True)
            traceback.print_exc()
    else:
        print("[Crawler] Azure credentials missing — crawler idle until configured.", flush=True)

    while True:
        try:
            await asyncio.sleep(CRAWL_INTERVAL_SECONDS)
            now = ist_now()
            current_date_str = now.strftime("%Y-%m-%d")

            if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
                print(f"[{now.strftime('%H:%M:%S')} Crawler] Skipped — Azure credentials not configured.", flush=True)
                continue

            # IST midnight roll: seal the concluding day (fetch leftover pulses, then finalize)
            if current_date_str != last_settled_date:
                prev_date_str = ist_yesterday()
                try:
                    settle = await loop.run_in_executor(None, _run_midnight_settlement, prev_date_str)
                    print(
                        f"[{now.strftime('%H:%M:%S')} Midnight Settlement] "
                        f"Sealed {settle['date']}: pulses={settle['pulses']} "
                        f"updated={settle['updated']} finalized={settle['settled']}",
                        flush=True,
                    )
                except Exception as e:
                    print(f"[{now.strftime('%H:%M:%S')} Midnight Settlement Error]: {e}", flush=True)
                    traceback.print_exc()
                last_settled_date = current_date_str

            result = await loop.run_in_executor(None, _run_incremental_sync)
            delta = result["delta"]
            print(
                f"[{now.strftime('%H:%M:%S')} Crawler Auto-Sync] "
                f"pulses={result['pulses']} updated_days={result['updated_user_days']} "
                f"devices={result.get('devices_synced', 0)} "
                f"delta=+{delta.get('added', 0)}/~{delta.get('updated', 0)}/-{delta.get('removed', 0)}",
                flush=True,
            )
        except asyncio.CancelledError:
            print("[Crawler] Cancelled — shutting down.", flush=True)
            raise
        except Exception as e:
            print(f"[Crawler Daemon Error]: {e}", flush=True)
            traceback.print_exc()
            await asyncio.sleep(60)


def _ensure_aad_object_ids() -> int:
    """Backfill users.aad_object_id from Graph directory when missing."""
    missing = sql_db.count_users_missing_aad_id()
    if missing <= 0:
        return 0
    print(f"[Teams Presence] {missing} users missing aad_object_id — syncing directory...", flush=True)
    try:
        catalog = graph_client.fetch_managed_devices_catalog()
        device_map = catalog.get("by_upn") or {}
        registry = catalog.get("by_aad_device_id") or {}
        if registry:
            sql_db.sync_device_registry(registry)
        live_users = graph_client.fetch_users(max_users=2500)
        if live_users:
            # fetch_users returns Graph id as "id"
            return sql_db.sync_live_employees(live_users, devices=device_map, replace_demo=False)
    except Exception as e:
        print(f"[Teams Presence] Directory sync for aad ids failed: {e}", flush=True)
    return 0


def _run_teams_presence_poll() -> dict:
    """
    Poll Graph v1.0 Presence for all users with aad_object_id and store samples.
    Additive to Entra sign-in logs — does not change attendance status rules (Stage A).
    """
    from app.services.presence import is_teams_active

    if not settings.ENABLE_TEAMS_PRESENCE:
        return {"status": "disabled", "polled": 0}

    _ensure_aad_object_ids()
    users = sql_db.get_users_with_aad_ids()
    if not users:
        return {"status": "no_aad_ids", "polled": 0}

    aad_ids = [u["aad_object_id"] for u in users]
    aad_to_uid = {u["aad_object_id"]: u["user_id"] for u in users}

    presences = graph_client.fetch_presences_by_user_ids(aad_ids)
    now = ist_now()
    day = now.strftime("%Y-%m-%d")
    sampled_at = now.strftime("%Y-%m-%d %H:%M:%S")

    rows = []
    active_n = 0
    for p in presences:
        aad = p.get("id")
        uid = aad_to_uid.get(aad)
        if not uid:
            continue
        # Collapse Graph statuses → binary Active/Inactive; never persist raw strings
        active = is_teams_active(p.get("availability"), p.get("activity"))
        if active:
            active_n += 1
        rows.append({
            "user_id": uid,
            "date": day,
            "sampled_at": sampled_at,
            "is_active": active,
        })

    saved = {"transitions_appended": 0, "daily_touched": 0, "rows_purged": 0}
    if rows:
        saved = sql_db.save_teams_presence_snapshot(rows)

    return {
        "status": "success",
        "polled": len(presences),
        "mapped": len(rows),
        "active_now": active_n,
        "transitions_appended": saved.get("transitions_appended", 0),
        "daily_touched": saved.get("daily_touched", 0),
        "rows_purged": saved.get("rows_purged", 0),
        "retention_days": saved.get("retention_days"),
        "sampled_at": sampled_at,
    }


async def scheduled_teams_presence_job():
    """Poll Teams presence every TEAMS_PRESENCE_INTERVAL_SECONDS (default 120s)."""
    await asyncio.sleep(5)
    interval = max(60, int(settings.TEAMS_PRESENCE_INTERVAL_SECONDS or 120))
    loop = asyncio.get_running_loop()
    print(
        f"[Teams Presence] Starting poller | interval={interval}s | enabled={settings.ENABLE_TEAMS_PRESENCE}",
        flush=True,
    )

    while True:
        try:
            if not (
                settings.ENABLE_TEAMS_PRESENCE
                and settings.AZURE_TENANT_ID
                and settings.AZURE_CLIENT_ID
                and settings.AZURE_CLIENT_SECRET
            ):
                await asyncio.sleep(interval)
                continue

            result = await loop.run_in_executor(None, _run_teams_presence_poll)
            print(
                f"[{ist_now().strftime('%H:%M:%S')} Teams Presence] "
                f"status={result.get('status')} polled={result.get('polled')} "
                f"active_now={result.get('active_now')} "
                f"flips={result.get('transitions_appended')} "
                f"daily={result.get('daily_touched')} "
                f"purged={result.get('rows_purged')} "
                f"retain={result.get('retention_days')}d",
                flush=True,
            )
            await asyncio.sleep(interval)
        except asyncio.CancelledError:
            print("[Teams Presence] Cancelled — shutting down.", flush=True)
            raise
        except Exception as e:
            print(f"[Teams Presence Error]: {e}", flush=True)
            traceback.print_exc()
            await asyncio.sleep(60)
