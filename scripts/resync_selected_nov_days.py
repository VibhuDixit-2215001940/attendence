"""
Resync selected Nov days from Graph into SQLite.
Skips any date that already has at least one sign_in_logs row.
Leaves today unfinalized.
"""
import sys
import os
import time
from datetime import datetime, timedelta

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.config import settings
from app.database import sql_db, SignInLogModel
from app.services.graph import graph_client

TARGET_DATES = [
    "2026-11-10",
    "2026-11-12",
    "2026-11-13",
    "2026-11-14",
    "2026-11-15",
    "2026-11-16",
    "2026-11-17",
    "2026-11-18",
]


def ist_today() -> str:
    return (datetime.utcnow() + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")


def day_has_logs(day: str) -> int:
    session = sql_db.get_session()
    try:
        return session.query(SignInLogModel).filter(SignInLogModel.date == day).count()
    finally:
        session.close()


def process_day(day: str, today: str) -> dict:
    existing = day_has_logs(day)
    if existing > 0:
        print(f"[{day}] SKIP — already has {existing} sign_in_logs rows", flush=True)
        return {
            "date": day,
            "pulses": 0,
            "updated": 0,
            "settled": 0,
            "day_rows": existing,
            "status": "SKIPPED",
        }

    t0 = time.time()
    print("\n" + "=" * 72, flush=True)
    print(f"[{datetime.now().strftime('%H:%M:%S')}] DAY START -> {day}", flush=True)
    print("=" * 72, flush=True)

    logs = graph_client.fetch_smart_attendance_logs(target_date_str=day)
    print(f"[{day}] Graph pulses fetched: {len(logs)}", flush=True)

    updated = 0
    if logs:
        updated = sql_db.save_live_sign_in_logs(logs, replace_demo=False)
        print(f"[{day}] Saved employee-days: {updated}", flush=True)
    else:
        print(f"[{day}] No pulses returned (weekend/holiday or Graph empty).", flush=True)

    settled = 0
    if day < today:
        settled = sql_db.finalize_daily_attendance(day)
        print(f"[{day}] Finalized EOD records: {settled}", flush=True)
    else:
        print(f"[{day}] Today — left open (is_finalized=0).", flush=True)

    day_rows = day_has_logs(day)
    elapsed = time.time() - t0
    print(f"[{day}] DONE in {elapsed:.1f}s | day_rows={day_rows}", flush=True)
    return {
        "date": day,
        "pulses": len(logs),
        "updated": updated,
        "settled": settled,
        "day_rows": day_rows,
        "status": "OK",
    }


def main():
    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        print("ERROR: Azure credentials missing in backend/.env", flush=True)
        sys.exit(1)

    today = ist_today()
    print(f"=== SELECTED-DAY RESYNC | IST today={today} ===", flush=True)
    print(f"Targets: {', '.join(TARGET_DATES)}", flush=True)

    emps = sql_db.get_employees()
    print(f"[Users] {len(emps)} employees in DB", flush=True)

    summary = []
    for day in TARGET_DATES:
        try:
            summary.append(process_day(day, today))
        except Exception as e:
            print(f"[{day}] FATAL: {e}", flush=True)
            summary.append({
                "date": day,
                "pulses": 0,
                "updated": 0,
                "settled": 0,
                "day_rows": day_has_logs(day),
                "status": str(e),
            })
            continue

    print("\n" + "=" * 88, flush=True)
    print(
        f"{'Date':<12} | {'Pulses':>7} | {'Updated':>7} | {'Settled':>7} | {'Rows':>6} | Status",
        flush=True,
    )
    print("-" * 88, flush=True)
    for r in summary:
        print(
            f"{r['date']:<12} | {r['pulses']:>7} | {r['updated']:>7} | {r['settled']:>7} | "
            f"{r['day_rows']:>6} | {r['status']}",
            flush=True,
        )
    print("=" * 88, flush=True)


if __name__ == "__main__":
    main()
