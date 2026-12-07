from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Query

from app.config import settings
from app.database import sql_db
from app.services.graph import graph_client
from app.utils.helpers import ist_now, ist_yesterday

router = APIRouter(prefix="/cron", tags=["Vercel & External Scheduled Crons"])


def _require_cron_auth(x_cron_secret: Optional[str]) -> None:
    """If CRON_SECRET is configured, require matching X-Cron-Secret header."""
    expected = (settings.CRON_SECRET or "").strip()
    if not expected:
        return
    if (x_cron_secret or "").strip() != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing X-Cron-Secret")


@router.get("/sync")
@router.post("/sync")
def trigger_periodic_sync(x_cron_secret: Optional[str] = Header(default=None, alias="X-Cron-Secret")):
    """
    Cron trigger for recurring synchronization (~every 6–10 minutes).
    Runs Microsoft Graph delta sync and fetches latest sign-in telemetry pulses.
    """
    _require_cron_auth(x_cron_secret)

    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        return {
            "status": "skipped",
            "message": "Azure credentials not configured. Skipping live sync.",
        }

    try:
        # Keep buddy-punch ownership map fresh when laptops are reassigned / replaced
        devices_synced = 0
        try:
            catalog = graph_client.fetch_managed_devices_catalog()
            by_aad = catalog.get("by_aad_device_id") or {}
            by_upn = catalog.get("by_upn") or {}
            if by_aad:
                devices_synced = sql_db.sync_device_registry(by_aad, prune_missing=True)
            if by_upn:
                session = sql_db.get_session()
                try:
                    from app.database import UserModel
                    for u in session.query(UserModel).all():
                        email = (u.email or "").strip().lower()
                        label = by_upn.get(email) if email else None
                        if label and u.device_serial_number != label:
                            u.device_serial_number = label
                    session.commit()
                except Exception:
                    session.rollback()
                finally:
                    session.close()
        except Exception as e:
            print(f"[Cron Sync] Device registry refresh failed (continuing): {e}", flush=True)

        delta_res = graph_client.sync_delta_users(sql_db)
        recent_logs = graph_client.fetch_smart_attendance_logs(since_minutes=45)
        logs_count = 0
        if recent_logs:
            logs_count = sql_db.save_live_sign_in_logs(recent_logs, replace_demo=False)

        return {
            "status": "success",
            "timestamp": ist_now().strftime("%Y-%m-%d %H:%M:%S"),
            "ist_date": ist_now().strftime("%Y-%m-%d"),
            "delta": delta_res,
            "synced_pulses": len(recent_logs or []),
            "updated_user_days": logs_count,
            "devices_synced": devices_synced,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Cron sync error: {str(e)}")


@router.get("/midnight-settlement")
@router.post("/midnight-settlement")
def trigger_midnight_settlement(
    target_date: Optional[str] = Query(None),
    x_cron_secret: Optional[str] = Header(default=None, alias="X-Cron-Secret"),
):
    """
    Cron trigger for Midnight EOD Settlement (IST).
    Re-fetches the concluding day's Graph pulses, then finalizes punch-out / hours / status.
    Schedule at 18:30 UTC (= 00:00 IST).
    """
    _require_cron_auth(x_cron_secret)

    date_to_settle = target_date or ist_yesterday()
    try:
        pulled = 0
        updated = 0
        if settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET:
            logs = graph_client.fetch_smart_attendance_logs(target_date_str=date_to_settle)
            pulled = len(logs or [])
            if logs:
                updated = sql_db.save_live_sign_in_logs(logs, replace_demo=False)

        settled_count = sql_db.finalize_daily_attendance(date_to_settle)
        return {
            "status": "success",
            "timestamp": ist_now().strftime("%Y-%m-%d %H:%M:%S"),
            "settled_date": date_to_settle,
            "pulses_refetched": pulled,
            "employee_days_updated": updated,
            "records_finalized": settled_count,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Midnight settlement error: {str(e)}")


@router.get("/teams-presence")
@router.post("/teams-presence")
def trigger_teams_presence_poll(x_cron_secret: Optional[str] = Header(default=None, alias="X-Cron-Secret")):
    """
    Manual/backup trigger for Teams Presence poll (Graph v1.0).
    Normally run in-process every ~2 minutes on Railway.
    """
    _require_cron_auth(x_cron_secret)
    if not settings.ENABLE_TEAMS_PRESENCE:
        return {"status": "disabled", "message": "ENABLE_TEAMS_PRESENCE=0"}
    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        return {"status": "skipped", "message": "Azure credentials not configured."}
    try:
        from app.services.crawler import _run_teams_presence_poll
        result = _run_teams_presence_poll()
        result["timestamp"] = ist_now().strftime("%Y-%m-%d %H:%M:%S")
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Teams presence poll error: {str(e)}")
