"""
Production backfill: upgrade legacy swipes → rich {time,ip,app}, then re-fetch
authentic per-pulse IPs from Microsoft Graph for each date present in the DB.

Usage (from repo root):
  backend\\Scripts\\python.exe scripts\\backfill_rich_swipes.py
  backend\\Scripts\\python.exe scripts\\backfill_rich_swipes.py --dates 2026-11-17,2026-11-18
  backend\\Scripts\\python.exe scripts\\backfill_rich_swipes.py --migrate-only
"""
import argparse
import sys
import os
import time
from datetime import datetime, timedelta

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.services.graph import graph_client
from app.database import sql_db, SignInLogModel
from app.config import settings


def available_dates():
    session = sql_db.get_session()
    try:
        rows = session.query(SignInLogModel.date).distinct().order_by(SignInLogModel.date.asc()).all()
        return [r[0] for r in rows if r[0]]
    finally:
        session.close()


def main():
    parser = argparse.ArgumentParser(description="Backfill rich Intune swipe IPs")
    parser.add_argument("--dates", type=str, default="", help="Comma-separated YYYY-MM-DD list")
    parser.add_argument("--migrate-only", action="store_true", help="Only upgrade legacy JSON shape")
    args = parser.parse_args()

    print("=== RICH SWIPE MIGRATION ===", flush=True)
    metrics = sql_db.migrate_legacy_swipes_to_rich()
    print(f"Migration metrics: {metrics}", flush=True)

    if args.migrate_only:
        print("Migrate-only complete. Re-run without --migrate-only to restore authentic Graph IPs.", flush=True)
        return

    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        print("ERROR: Azure credentials missing in backend/.env — cannot re-fetch Graph IPs.", flush=True)
        sys.exit(1)

    if args.dates.strip():
        dates = [d.strip() for d in args.dates.split(",") if d.strip()]
    else:
        dates = available_dates()

    today_str = (datetime.utcnow() + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")
    print(f"\n=== GRAPH RE-SYNC FOR {len(dates)} DATE(S) ===", flush=True)

    summary = []
    for d_str in dates:
        t0 = time.time()
        print(f"\n[{d_str}] Fetching full-day sign-ins from Graph...", flush=True)
        try:
            logs = graph_client.fetch_smart_attendance_logs(target_date_str=d_str)
            updated = sql_db.save_live_sign_in_logs(logs, replace_demo=False) if logs else 0
            settled = 0
            if d_str < today_str:
                settled = sql_db.finalize_daily_attendance(d_str)
            elapsed = time.time() - t0
            print(
                f"[{d_str}] pulses={len(logs)} employee_days={updated} finalized={settled} in {elapsed:.1f}s",
                flush=True,
            )
            summary.append((d_str, len(logs), updated, settled, "OK"))
        except Exception as e:
            print(f"[{d_str}] ERROR: {e}", flush=True)
            summary.append((d_str, 0, 0, 0, str(e)))

    print("\n" + "=" * 72, flush=True)
    print(f"{'Date':<12} | {'Pulses':<8} | {'Updated':<8} | {'Settled':<8} | Status", flush=True)
    for row in summary:
        print(f"{row[0]:<12} | {row[1]:<8} | {row[2]:<8} | {row[3]:<8} | {row[4]}", flush=True)
    print("=" * 72, flush=True)


if __name__ == "__main__":
    main()
