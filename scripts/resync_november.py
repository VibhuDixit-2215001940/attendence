"""
Full Uncapped Synchronization for November 2026 (CleanMax Attendance AI)
Iterates through every date in November 2026 up to today (Nov 16),
fetches 100% of all sign-in pulses from Microsoft Graph API with zero caps,
updates sign_in_logs and recalculates/finalizes daily attendance in SQLite database.
"""
import sys
import os
import time
from datetime import datetime, timedelta

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.services.graph import graph_client
from app.database import sql_db, SessionLocal, UserModel, SignInLogModel, DailyUserCalendarModel

nov_dates = [
    "2026-11-02",
    "2026-11-03",
    "2026-11-04",
    "2026-11-05",
    "2026-11-06",
    "2026-11-07",
    "2026-11-09",
    "2026-11-10",
    "2026-11-11",
    "2026-11-12",
    "2026-11-13",
    "2026-11-14",
    "2026-11-15",
    "2026-11-16"
]

print("=== STARTING FULL NOVEMBER 2026 SYNCHRONIZATION (100% UNCAPPED) ===", flush=True)

summary = []
today_str = (datetime.utcnow() + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")

for d_str in nov_dates:
    t0 = time.time()
    print(f"\n[{datetime.now().strftime('%H:%M:%S')}] [{d_str}] Fetching 100% of pulses from Microsoft Graph...", flush=True)
    try:
        logs = graph_client.fetch_smart_attendance_logs(d_str)
        t_fetch = time.time()
        print(f"[{d_str}] Retrieved {len(logs)} authentic CleanMax pulses in {t_fetch - t0:.1f}s", flush=True)
        
        if logs:
            updated_count = sql_db.save_live_sign_in_logs(logs, replace_demo=False)
            
            # Finalize past dates (today remains open / ongoing)
            if d_str != today_str:
                settled = sql_db.finalize_daily_attendance(d_str)
                print(f"[{d_str}] Saved to DB: {updated_count} employee days updated, {settled} finalized.", flush=True)
            else:
                print(f"[{d_str}] Today's live logs updated: {updated_count} active records (ongoing session).", flush=True)
                
            summary.append((d_str, len(logs), updated_count, "OK"))
        else:
            summary.append((d_str, 0, 0, "No pulses"))
    except Exception as e:
        print(f"[{d_str}] ERROR: {e}", flush=True)
        summary.append((d_str, 0, 0, f"ERR: {e}"))

print("\n" + "="*80, flush=True)
print("=== NOVEMBER 2026 FULL RE-SYNC SUMMARY ===", flush=True)
print(f"{'Date':<12} | {'Pulses Fetched':<16} | {'Employees Updated':<18} | {'Status':<10}", flush=True)
print("="*80, flush=True)
for d, p_cnt, e_cnt, stat in summary:
    print(f"{d:<12} | {p_cnt:<16} | {e_cnt:<18} | {stat:<10}", flush=True)
print("="*80, flush=True)
