import os
import sys
import json
import sqlite3
from datetime import datetime, date, timedelta

# Ensure backend directory is in sys.path
backend_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend")
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.database import sql_db, engine, DailyUserCalendarModel, SignInLogModel, UserModel, LocationShiftMappingModel
from app.services.attendance import resolve_ip_location, is_office_ip

def run_migration():
    print("=" * 70)
    print("STARTING HISTORICAL ATTENDANCE RECALCULATION & IP SUBNET SYNC")
    print("=" * 70)

    # 1. Ensure location shift mappings are updated with official client subnets
    sql_db.init_defaults()
    print("✅ Verified official client corporate IP subnets in location_shift_mapping")

    session = sql_db.get_session()
    today_str = datetime.now().strftime("%Y-%m-%d")
    today_date = datetime.now().date()

    try:
        # Check distinct dates in calendar
        all_dates = [
            r[0] for r in session.query(DailyUserCalendarModel.date)
            .distinct()
            .order_by(DailyUserCalendarModel.date)
            .all()
        ]
        print(f"📅 Found {len(all_dates)} calendar dates in DB: {all_dates}")

        # Summary counters
        from sqlalchemy import text
        with engine.connect() as conn:
            before_counts = conn.execute(text("SELECT status, count(*) FROM daily_user_calendar GROUP BY status")).fetchall()
            print("\n📊 Status counts BEFORE migration:")
            for st, cnt in sorted(before_counts):
                print(f"  - {st}: {cnt}")

        # 2. Iterate through each past date
        total_updated = 0
        wfh_count = 0
        late_count = 0
        present_count = 0
        half_day_count = 0
        absent_count = 0
        weekend_count = 0

        for d_str in all_dates:
            d_obj = datetime.strptime(d_str, "%Y-%m-%d").date()
            is_weekend = d_obj.weekday() >= 5
            is_today = (d_str == today_str)

            # Fetch swipes for this date
            swipes_records = session.query(SignInLogModel).filter_by(date=d_str).all()
            swipes_map = {s.user_id: (json.loads(s.swipes or "[]"), s.ip_address) for s in swipes_records}

            # Shift timing rules
            shift_time = datetime.strptime("09:30:00", "%H:%M:%S").time()
            shift_start_dt = datetime.combine(d_obj, shift_time)
            late_threshold = shift_start_dt + timedelta(minutes=15)

            # Get calendar records for this date
            cal_records = session.query(DailyUserCalendarModel).filter_by(date=d_str).all()

            for cal in cal_records:
                swipe_data = swipes_map.get(cal.user_id)
                user_swipes = swipe_data[0] if swipe_data else []
                user_ip = swipe_data[1] if swipe_data else None

                if user_swipes:
                    user_swipes = sorted(user_swipes)
                    first_t = datetime.strptime(user_swipes[0], "%H:%M:%S")
                    last_t = datetime.strptime(user_swipes[-1], "%H:%M:%S")
                    diff_hrs = (last_t - first_t).total_seconds() / 3600.0
                    net_hrs = max(0.0, round(diff_hrs - 0.75, 1)) if diff_hrs >= 5.0 else round(diff_hrs, 1)

                    is_off, loc_name = resolve_ip_location(user_ip or "")
                    first_dt = datetime.combine(d_obj, first_t.time())
                    is_late = first_dt > late_threshold

                    if is_today:
                        # Ongoing day
                        if not is_off:
                            st = "WFH"
                        elif is_late:
                            st = "Late"
                        else:
                            st = "Present"

                        cal.in_time = first_t.strftime("%I:%M %p")
                        cal.out_time = None
                        cal.latest_pulse = last_t.strftime("%I:%M %p")
                        cal.active_time = round(diff_hrs, 1)
                        cal.status = st
                        cal.is_finalized = 0
                    else:
                        # Concluded day
                        if is_weekend:
                            if is_off and net_hrs >= 4.0:
                                st = "Present"
                            else:
                                st = "Weekend"
                                weekend_count += 1
                        elif not is_off:
                            st = "WFH"
                            wfh_count += 1
                        elif is_late:
                            st = "Late"
                            late_count += 1
                        elif net_hrs >= 8.0:
                            st = "Present"
                            present_count += 1
                        elif net_hrs >= 4.0:
                            st = "Half Day"
                            half_day_count += 1
                        else:
                            st = "Half Day"
                            half_day_count += 1

                        cal.in_time = first_t.strftime("%I:%M %p")
                        cal.out_time = last_t.strftime("%I:%M %p")
                        cal.latest_pulse = last_t.strftime("%I:%M %p")
                        cal.active_time = net_hrs
                        cal.status = st
                        cal.is_finalized = 1

                else:
                    # 0 swipes
                    if is_today:
                        # TODAY with 0 swipes: Mark Upcoming / Awaiting Sign-in, NOT Absent!
                        cal.in_time = None
                        cal.out_time = None
                        cal.latest_pulse = None
                        cal.active_time = 0.0
                        cal.status = "Upcoming"
                        cal.is_finalized = 0
                    elif is_weekend:
                        cal.in_time = None
                        cal.out_time = None
                        cal.latest_pulse = None
                        cal.active_time = 0.0
                        cal.status = "Weekend"
                        cal.is_finalized = 1
                        weekend_count += 1
                    else:
                        cal.in_time = None
                        cal.out_time = None
                        cal.latest_pulse = None
                        cal.active_time = 0.0
                        cal.status = "Absent"
                        cal.is_finalized = 1
                        absent_count += 1

                total_updated += 1

            if is_today:
                print(f"👉 Processed ongoing date {d_str}: records reset to active/ongoing state.")
            else:
                session.commit()

        session.commit()
        sql_db.invalidate_cache()
        print(f"\n🎉 Successfully updated {total_updated} records across all dates!")

        with engine.connect() as conn:
            after_counts = conn.execute(text("SELECT status, count(*) FROM daily_user_calendar GROUP BY status")).fetchall()
            print("\n📊 Status counts AFTER migration:")
            for st, cnt in sorted(after_counts):
                print(f"  - {st}: {cnt}")

    except Exception as e:
        session.rollback()
        print(f"❌ Error during migration: {e}")
        import traceback
        traceback.print_exc()
    finally:
        session.close()

if __name__ == "__main__":
    run_migration()
