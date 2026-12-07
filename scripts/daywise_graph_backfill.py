"""
Day-wise Graph backfill for authentic per-pulse Intune IPs.

- Keeps ONLY data from start_date (default 2026-11-11) onward
- Purges any older rows
- Processes ONE calendar day at a time (fetch → replace → finalize) to avoid Graph stalls
- Replaces that day's sign_in_logs completely (no merge of stale legacy IPs)

Usage (from repo root):
  backend\\Scripts\\python.exe scripts\\daywise_graph_backfill.py
  backend\\Scripts\\python.exe scripts\\daywise_graph_backfill.py --start 2026-11-11
"""
import argparse
import sys
import os
import time
from datetime import datetime, timedelta

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.config import settings
from app.database import sql_db, SignInLogModel, DailyUserCalendarModel
from app.services.graph import graph_client


def ist_today() -> str:
    return (datetime.utcnow() + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")


def daterange(start: str, end: str):
    cur = datetime.strptime(start, "%Y-%m-%d").date()
    last = datetime.strptime(end, "%Y-%m-%d").date()
    while cur <= last:
        yield cur.strftime("%Y-%m-%d")
        cur += timedelta(days=1)


def purge_before(start_date: str) -> dict:
    session = sql_db.get_session()
    try:
        deleted_logs = (
            session.query(SignInLogModel)
            .filter(SignInLogModel.date < start_date)
            .delete(synchronize_session=False)
        )
        deleted_cal = (
            session.query(DailyUserCalendarModel)
            .filter(DailyUserCalendarModel.date < start_date)
            .delete(synchronize_session=False)
        )
        session.commit()
        sql_db.invalidate_cache()
        return {"deleted_sign_in_logs": deleted_logs, "deleted_calendar": deleted_cal}
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def replace_day_from_graph(day: str, today: str) -> dict:
    """Delete existing day rows, fetch Graph pulses, save, finalize if past day."""
    session = sql_db.get_session()
    try:
        n_logs = (
            session.query(SignInLogModel)
            .filter(SignInLogModel.date == day)
            .delete(synchronize_session=False)
        )
        n_cal = (
            session.query(DailyUserCalendarModel)
            .filter(DailyUserCalendarModel.date == day)
            .delete(synchronize_session=False)
        )
        session.commit()
        sql_db.invalidate_cache()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

    print(f"  cleared existing rows: logs={n_logs}, calendar={n_cal}", flush=True)
    print(f"  fetching Graph /auditLogs/signIns for {day} ...", flush=True)
    t_fetch = time.time()
    logs = graph_client.fetch_smart_attendance_logs(target_date_str=day)
    print(f"  fetched {len(logs)} pulses in {time.time() - t_fetch:.1f}s", flush=True)

    updated = 0
    if logs:
        updated = sql_db.save_live_sign_in_logs(logs, replace_demo=False)

    settled = 0
    if day < today:
        settled = sql_db.finalize_daily_attendance(day)
        print(f"  finalized EOD for {day}: {settled} employees", flush=True)
    else:
        print(f"  left {day} open (ongoing today)", flush=True)

    # Spot-check: unique IPs in a sample day row
    session = sql_db.get_session()
    try:
        sample = session.query(SignInLogModel).filter(SignInLogModel.date == day).first()
        unique_ips = 0
        swipe_count = 0
        if sample:
            import json
            sw = json.loads(sample.swipes or "[]")
            swipe_count = len(sw)
            ips = {(s.get("ip") if isinstance(s, dict) else None) for s in sw}
            unique_ips = len([i for i in ips if i])
    finally:
        session.close()

    return {
        "pulses": len(logs),
        "employee_days": updated,
        "settled": settled,
        "sample_swipes": swipe_count,
        "sample_unique_ips": unique_ips,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", default="2026-11-11", help="Inclusive start date YYYY-MM-DD")
    parser.add_argument("--end", default="", help="Inclusive end date (default: IST today)")
    args = parser.parse_args()

    start = args.start.strip()
    end = (args.end or ist_today()).strip()
    today = ist_today()

    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        print("ERROR: Azure credentials missing in backend/.env", flush=True)
        sys.exit(1)

    print("=" * 72, flush=True)
    print(f"DAY-WISE GRAPH BACKFILL  |  keep from {start} to {end}  |  IST today={today}", flush=True)
    print("=" * 72, flush=True)

    print("\n[1/2] Purging any data before start date...", flush=True)
    purged = purge_before(start)
    print(f"  purged: {purged}", flush=True)

    dates = list(daterange(start, end))
    print(f"\n[2/2] Processing {len(dates)} day(s) one-by-one...\n", flush=True)

    summary = []
    for i, day in enumerate(dates, 1):
        print(f"----- ({i}/{len(dates)}) {day} -----", flush=True)
        t0 = time.time()
        try:
            stats = replace_day_from_graph(day, today)
            elapsed = time.time() - t0
            print(
                f"  DONE {day}: pulses={stats['pulses']} employees={stats['employee_days']} "
                f"settled={stats['settled']} sample_swipes={stats['sample_swipes']} "
                f"sample_unique_ips={stats['sample_unique_ips']} ({elapsed:.1f}s)\n",
                flush=True,
            )
            summary.append((day, stats["pulses"], stats["employee_days"], stats["settled"], "OK"))
        except Exception as e:
            print(f"  ERROR {day}: {e}\n", flush=True)
            summary.append((day, 0, 0, 0, str(e)))
            # Continue to next day rather than aborting entire run
            continue

    print("=" * 72, flush=True)
    print(f"{'Date':<12} | {'Pulses':<8} | {'Employees':<10} | {'Settled':<8} | Status", flush=True)
    print("-" * 72, flush=True)
    for row in summary:
        print(f"{row[0]:<12} | {row[1]:<8} | {row[2]:<10} | {row[3]:<8} | {row[4]}", flush=True)
    print("=" * 72, flush=True)

    session = sql_db.get_session()
    try:
        mn, mx, cnt = session.execute(
            __import__("sqlalchemy").text("SELECT MIN(date), MAX(date), COUNT(*) FROM sign_in_logs")
        ).fetchone()
        before = session.execute(
            __import__("sqlalchemy").text("SELECT COUNT(*) FROM sign_in_logs WHERE date < :s"),
            {"s": start},
        ).fetchone()[0]
    finally:
        session.close()
    print(f"DB now: min={mn} max={mx} rows={cnt} before_{start}={before}", flush=True)


if __name__ == "__main__":
    main()
