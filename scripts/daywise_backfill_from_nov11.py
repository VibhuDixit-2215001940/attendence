"""
Day-wise Graph backfill from 2026-11-11 through today (IST).
Processes ONE calendar day fully (fetch → save rich swipes → finalize) before the next.
Also purges any attendance rows before 2026-11-11.
"""
import sys
import os
import time
from datetime import datetime, timedelta

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.config import settings
from app.database import sql_db, SignInLogModel, DailyUserCalendarModel
from app.services.graph import graph_client

BASELINE = "2026-11-11"


def ist_today() -> str:
    return (datetime.utcnow() + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")


def date_range(start: str, end: str):
    cur = datetime.strptime(start, "%Y-%m-%d").date()
    last = datetime.strptime(end, "%Y-%m-%d").date()
    out = []
    while cur <= last:
        out.append(cur.strftime("%Y-%m-%d"))
        cur += timedelta(days=1)
    return out


def purge_before_baseline():
    session = sql_db.get_session()
    try:
        n_logs = session.query(SignInLogModel).filter(SignInLogModel.date < BASELINE).delete(synchronize_session=False)
        n_cal = session.query(DailyUserCalendarModel).filter(DailyUserCalendarModel.date < BASELINE).delete(synchronize_session=False)
        session.commit()
        print(f"[Purge] Removed pre-{BASELINE}: sign_in_logs={n_logs}, daily_user_calendar={n_cal}", flush=True)
    except Exception as e:
        session.rollback()
        raise e
    finally:
        session.close()


def ensure_users():
    emps = sql_db.get_employees()
    print(f"[Users] {len(emps)} employees in DB", flush=True)
    if len(emps) < 50:
        print("[Users] Syncing directory + Intune devices from Graph...", flush=True)
        res = graph_client.sync_live_telemetry(sql_db, max_users=500, target_date_str=None)
        # sync_live_telemetry also pulls today's logs; that's fine
        print(f"[Users] Sync result: {res}", flush=True)
    else:
        print("[Users] Directory present — skipping full user sync.", flush=True)


def process_day(d_str: str, today_str: str) -> dict:
    t0 = time.time()
    print("\n" + "=" * 72, flush=True)
    print(f"[{datetime.now().strftime('%H:%M:%S')}] DAY START -> {d_str}", flush=True)
    print("=" * 72, flush=True)

    logs = graph_client.fetch_smart_attendance_logs(target_date_str=d_str)
    print(f"[{d_str}] Graph pulses fetched: {len(logs)}", flush=True)

    updated = 0
    if logs:
        updated = sql_db.save_live_sign_in_logs(logs, replace_demo=False)
        print(f"[{d_str}] Saved rich swipe employee-days: {updated}", flush=True)
    else:
        print(f"[{d_str}] No pulses returned (weekend/holiday or Graph empty).", flush=True)

    settled = 0
    if d_str < today_str:
        settled = sql_db.finalize_daily_attendance(d_str)
        print(f"[{d_str}] Finalized EOD records: {settled}", flush=True)
    else:
        print(f"[{d_str}] Today — left open (is_finalized=0, live pulses).", flush=True)

    # Verify sample has real IPs
    session = sql_db.get_session()
    try:
        row = session.query(SignInLogModel).filter_by(date=d_str).first()
        sample = (row.swipes[:160] if row and row.swipes else None)
        day_rows = session.query(SignInLogModel).filter_by(date=d_str).count()
    finally:
        session.close()

    elapsed = time.time() - t0
    print(f"[{d_str}] DONE in {elapsed:.1f}s | day_rows={day_rows} | sample={sample}", flush=True)
    return {
        "date": d_str,
        "pulses": len(logs),
        "updated": updated,
        "settled": settled,
        "day_rows": day_rows,
        "seconds": round(elapsed, 1),
        "status": "OK",
    }


def main():
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--start-from", default=BASELINE, help="Resume from this YYYY-MM-DD (inclusive)")
    parser.add_argument("--only", default="", help="Single YYYY-MM-DD to process")
    args = parser.parse_args()

    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        print("ERROR: Azure credentials missing in backend/.env", flush=True)
        sys.exit(1)

    today_str = ist_today()
    if args.only.strip():
        dates = [args.only.strip()]
    else:
        start = args.start_from.strip() or BASELINE
        if start < BASELINE:
            start = BASELINE
        dates = [d for d in date_range(BASELINE, today_str) if d >= start]
    print(f"=== DAY-WISE BACKFILL {dates[0]} -> {dates[-1]} ({len(dates)} days) ===", flush=True)

    purge_before_baseline()
    ensure_users()

    summary = []
    for d_str in dates:
        try:
            summary.append(process_day(d_str, today_str))
        except Exception as e:
            print(f"[{d_str}] FATAL: {e}", flush=True)
            summary.append({
                "date": d_str, "pulses": 0, "updated": 0, "settled": 0,
                "day_rows": 0, "seconds": 0, "status": str(e),
            })
            # Continue to next day rather than aborting entire run
            continue

    print("\n" + "=" * 80, flush=True)
    print(f"{'Date':<12} | {'Pulses':>7} | {'Updated':>7} | {'Settled':>7} | {'Rows':>6} | {'Sec':>6} | Status", flush=True)
    print("-" * 80, flush=True)
    for r in summary:
        print(
            f"{r['date']:<12} | {r['pulses']:>7} | {r['updated']:>7} | {r['settled']:>7} | "
            f"{r['day_rows']:>6} | {r['seconds']:>6} | {r['status']}",
            flush=True,
        )
    print("=" * 80, flush=True)

    # Final integrity check
    session = sql_db.get_session()
    try:
        bad = session.query(SignInLogModel).filter(SignInLogModel.date < BASELINE).count()
        dates_now = sorted({x[0] for x in session.query(SignInLogModel.date).distinct().all() if x[0]})
        print(f"\n[Integrity] pre-baseline rows remaining: {bad}", flush=True)
        print(f"[Integrity] sign_in_logs dates now: {dates_now}", flush=True)
    finally:
        session.close()


if __name__ == "__main__":
    main()
