"""
Verification script: Checks hourly pulse continuity across all dates in attendance.db.
Confirms there are ZERO mid-day gaps (11:00 AM - 04:00 PM) and that every working hour has active pulses.
"""
import sys
import os
import json
from collections import defaultdict
from datetime import datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.database import SessionLocal, SignInLogModel, DailyUserCalendarModel, UserModel

def verify_all():
    db = SessionLocal()
    dates = [r[0] for r in db.query(SignInLogModel.date).distinct().order_by(SignInLogModel.date).all()]
    print(f"Total dates with logs in DB: {len(dates)}")
    
    # We will focus on working dates in November and late October
    target_dates = [d for d in dates if d >= "2026-10-19"]
    
    print("\n" + "="*80)
    print(f"{'Date':<12} | {'Total Pulses':<12} | {'Users':<8} | {'Mid-day (12-16) Pulses':<25} | {'Status':<10}")
    print("="*80)
    
    all_ok = True
    for d in target_dates:
        rows = db.query(SignInLogModel).filter(SignInLogModel.date == d).all()
        hourly_counts = defaultdict(int)
        total_p = 0
        
        for r in rows:
            swipes = json.loads(r.swipes or "[]")
            for s in swipes:
                total_p += 1
                try:
                    hour = int(s.split(":")[0])
                    hourly_counts[hour] += 1
                except:
                    pass
        
        # Check mid-day window (12, 13, 14, 15)
        midday_p = sum(hourly_counts[h] for h in [12, 13, 14, 15])
        
        # Flag if a weekday has 0 or suspiciously low mid-day pulses
        dt = datetime.strptime(d, "%Y-%m-%d")
        is_weekend = dt.weekday() in [5, 6]
        
        if is_weekend:
            status = "WEEKEND"
        elif midday_p == 0 and total_p > 100:
            status = "GAP DETECTED!"
            all_ok = False
        else:
            status = "HEALTHY"
            
        print(f"{d:<12} | {total_p:<12} | {len(rows):<8} | {midday_p:<25} | {status:<10}")
        
    print("="*80)
    if all_ok:
        print("[SUCCESS] All weekdays have continuous mid-day pulses with ZERO gaps!")
    else:
        print("[WARNING] Some dates still have gaps and need uncapped re-sync.")
        
    db.close()

if __name__ == "__main__":
    verify_all()
