"""
Full Re-Backfill Script for CleanMax Attendance AI
Iterates through all working dates from 2026-10-19 to 2026-11-16 (Microsoft Graph 30-day window),
fetches 100% of all sign-in pulses with zero caps and zero time gaps,
saves to SQLite database (attendance.db), and recalculates official daily calendar records.
"""
import sys
import os
import time
from datetime import datetime, timedelta

# Ensure backend is in python path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.services.graph import graph_client
from app.database import sql_db, SessionLocal, UserModel, SignInLogModel, DailyUserCalendarModel

def run_rebackfill():
    start_date = datetime(2026, 10, 19)
    end_date = datetime(2026, 11, 16)
    
    current = start_date
    dates_to_sync = []
    while current <= end_date:
        # Include all weekdays and saturdays (exclude sundays or include all)
        dates_to_sync.append(current.strftime("%Y-%m-%d"))
        current += timedelta(days=1)

    print(f"Starting full re-backfill across {len(dates_to_sync)} dates from {dates_to_sync[0]} to {dates_to_sync[-1]}...", flush=True)

    summary = []
    for d_str in dates_to_sync:
        t0 = time.time()
        print(f"\n=======================================================", flush=True)
        print(f"[{datetime.now().strftime('%H:%M:%S')}] Syncing 100% logs for date: {d_str}", flush=True)
        try:
            logs = graph_client.fetch_smart_attendance_logs(d_str)
            t_fetch = time.time()
            print(f"  -> Fetched {len(logs)} pulses in {t_fetch - t0:.1f}s", flush=True)
            
            if logs:
                updated_count = sql_db.save_live_sign_in_logs(logs, replace_demo=False)
                print(f"  -> Saved to DB: {updated_count} employee records updated", flush=True)
                
                # Finalize day settlement if not today
                today_str = (datetime.utcnow() + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")
                if d_str != today_str:
                    settled = sql_db.finalize_daily_attendance(d_str)
                    print(f"  -> Finalized EOD attendance: {settled} finalized", flush=True)
                
            summary.append((d_str, len(logs), "OK"))
        except Exception as e:
            print(f"  -> ERROR for {d_str}: {e}", flush=True)
            summary.append((d_str, 0, f"ERR: {e}"))

    print("\n\n================ RE-BACKFILL SUMMARY ================", flush=True)
    for d, count, stat in summary:
        print(f"{d}: {count} pulses ({stat})", flush=True)
    print("=====================================================", flush=True)

if __name__ == "__main__":
    run_rebackfill()
