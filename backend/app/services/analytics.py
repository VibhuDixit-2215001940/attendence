from datetime import datetime, timedelta, time as dtime
from app.utils.helpers import ist_today, ist_now

from typing import List, Dict, Any, Optional, Tuple

from app.models import (

    SignInLog, Employee, AttendanceRecord,

    KpiMetrics, MatrixResponse, EmployeeMatrixRow, MatrixCell,

    HourlyDistribution, HoursBucket, AnalyticsCharts

)

from app.services.attendance import (
    compute_daily_attendance, parse_datetime, is_office_ip,
    resolve_ip_location, classify_attendance_status
)

from app.config import settings



def compute_kpis(records: List[AttendanceRecord], logs: List[SignInLog], target_date: str) -> KpiMetrics:

    total_emp = len(records)

    if total_emp == 0:

        return KpiMetrics(

            total_employees=0, present_today=0, attendance_rate=0.0,

            on_time_count=0, late_count=0, wfo_count=0, wfh_count=0,

            avg_work_hours=0.0, interrupted_or_failed_logins=0

        )

        

    present_records = [r for r in records if r.status in ["Present", "Present (Active)", "Half-Day", "WFH", "WFH (Active)", "Present (Overtime)"] or (r.punch_in and r.status != "Absent")]

    late_records = [r for r in records if any("Late check-in" in a for a in r.anomalies)]

    on_time_records = [r for r in present_records if not any("Late check-in" in a for a in r.anomalies)]

    wfo_records = [r for r in present_records if r.work_mode == "Office"]
    wfh_records = [r for r in records if r.work_mode == "WFH" and r.punch_in]
    wfo_on_time = len([r for r in wfo_records if not any("Late check-in" in a for a in r.anomalies)])
    wfo_late = len([r for r in wfo_records if any("Late check-in" in a for a in r.anomalies)])

    total_hours = sum(r.total_hours for r in present_records)
    avg_hours = round(total_hours / max(1, len(present_records)), 1)

    

    # Calculate failed/interrupted logs for this target date

    target_dt_obj = datetime.strptime(target_date, "%Y-%m-%d").date()

    interrupted_count = 0

    for l in logs:

        dt = parse_datetime(l.created_date_time)

        if dt and dt.date() == target_dt_obj and l.status in ["Interrupted", "Failure"]:

            interrupted_count += 1

            

    attendance_rate = round((len(present_records) / total_emp) * 100, 1)

    trusted_count = len([r for r in records if r.device_trust_status == "trusted" and r.punch_in])

    proxy_count = len([r for r in records if r.device_trust_status == "flagged_unmanaged" and r.punch_in])

    

    return KpiMetrics(

        total_employees=total_emp,

        present_today=len(present_records),

        attendance_rate=attendance_rate,

        on_time_count=len(on_time_records),

        late_count=len(late_records),

        wfo_count=len(wfo_records),

        wfh_count=len(wfh_records),

        avg_work_hours=avg_hours,

        interrupted_or_failed_logins=interrupted_count,

        trusted_device_punches=trusted_count,
        proxy_flagged_punches=proxy_count,
        device_trust_rate=round((trusted_count / max(1, trusted_count + proxy_count)) * 100, 1) if (trusted_count + proxy_count) else 0.0,
        wfo_on_time=wfo_on_time,
        wfo_late=wfo_late
    )



def generate_attendance_matrix(

    start_date: Optional[str] = None,

    end_date: Optional[str] = None,

    employees: Optional[List[Employee]] = None,

    logs: Optional[List[SignInLog]] = None,

    shift_rules: Optional[dict] = None,

    page: int = 1,

    limit: int = 25,

    search: Optional[str] = None,

    department: Optional[str] = None,

    start_date_str: Optional[str] = None,
    end_date_str: Optional[str] = None,
    pre_paginated: bool = False,
    total_override: Optional[int] = None,
    departments_override: Optional[List[str]] = None,
    include_swipes: bool = False,
) -> MatrixResponse:

    s_date_str = start_date or start_date_str or "2026-10-01"

    e_date_str = end_date or end_date_str or "2026-10-31"

    employees = employees or []

    logs = logs or []

    shift_rules = shift_rules or {}

    shift_start_str = shift_rules.get("shift_start") or settings.SHIFT_START

    late_grace_minutes = int(shift_rules.get("late_grace_minutes") if shift_rules.get("late_grace_minutes") is not None else settings.LATE_GRACE_MINUTES)

    lunch_deduction = float(shift_rules.get("auto_lunch_deduction_hours") if shift_rules.get("auto_lunch_deduction_hours") is not None else settings.AUTO_LUNCH_DEDUCTION_HOURS)

    office_ips = shift_rules.get("office_ips") or None

    full_day_hours = float(
        shift_rules.get("full_day_hours")
        if shift_rules.get("full_day_hours") is not None
        else getattr(settings, "FULL_DAY_HOURS", 8.0)
    )
    half_day_hours = float(
        shift_rules.get("half_day_hours")
        if shift_rules.get("half_day_hours") is not None
        else getattr(settings, "HALF_DAY_HOURS", 4.0)
    )
    today_date = ist_now().date()
    from app.database import sql_db  # noqa: PLC0415 — per-cell shift rules

    if departments_override is not None:
        all_departments = departments_override
    else:
        unique_depts = sorted(list(set(e.department for e in employees if e.department)))
        all_departments = ["All"] + unique_depts

    if pre_paginated:
        total_records = total_override if total_override is not None else len(employees)
        total_pages = max(1, (total_records + limit - 1) // limit) if limit > 0 else 1
        page_emps = employees
    else:
        filtered_emps = employees
        if department and department != "All":
            filtered_emps = [e for e in filtered_emps if e.department == department]
        if search:
            s = search.lower().strip()
            filtered_emps = [
                e for e in filtered_emps
                if s in e.name.lower()
                or s in e.email.lower()
                or s in (e.role or "").lower()
                or s in (e.department or "").lower()
                or s in (e.office_location or "").lower()
                or s in e.id.lower()
            ]
        total_records = len(filtered_emps)
        total_pages = max(1, (total_records + limit - 1) // limit) if limit > 0 else 1
        if limit > 0:
            start_idx = (page - 1) * limit
            page_emps = filtered_emps[start_idx : start_idx + limit]
        else:
            page_emps = filtered_emps



    try:

        shift_time = datetime.strptime(shift_start_str, "%H:%M:%S").time()

    except ValueError:

        try:

            shift_time = datetime.strptime(shift_start_str, "%H:%M").time()

        except ValueError:

            shift_time = dtime(9, 30)



    start_dt = datetime.strptime(s_date_str, "%Y-%m-%d").date()

    end_dt = datetime.strptime(e_date_str, "%Y-%m-%d").date()



    date_list: List[str] = []

    curr = start_dt

    while curr <= end_dt:

        date_list.append(curr.strftime("%Y-%m-%d"))

        curr += timedelta(days=1)



    # 4. Pre-bucket logs only for the target window

    logs_by_day_user: Dict[date, Dict[str, List[Tuple[datetime, SignInLog]]]] = {}

    for log in logs:

        dt = parse_datetime(log.created_date_time)

        if not dt:

            continue

        d = dt.date()

        if start_dt <= d <= end_dt:

            if d not in logs_by_day_user:

                logs_by_day_user[d] = {}

            upn = log.user_principal_name.lower().strip()

            if upn not in logs_by_day_user[d]:

                logs_by_day_user[d][upn] = []

            logs_by_day_user[d][upn].append((dt, log))



    # Pre-sort logs chronologically

    for d, user_map in logs_by_day_user.items():

        for upn, entry_list in user_map.items():

            entry_list.sort(key=lambda x: x[0])



    # Pre-load official daily_user_calendar entries and rich sign_in_logs swipes
    cal_map: Dict[Tuple[str, str], Any] = {}
    swipes_map: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
    swipe_count_map: Dict[Tuple[str, str], int] = {}
    primary_ip_map: Dict[Tuple[str, str], Optional[str]] = {}
    office_anchor_map: Dict[Tuple[str, str], bool] = {}
    office_location_map: Dict[Tuple[str, str], str] = {}
    teams_presence_map: Dict[Tuple[str, str], Any] = {}

    try:
        from app.database import sql_db, DailyUserCalendarModel, SignInLogModel
        from app.utils.swipes import parse_swipes, format_swipes_for_api, resolve_swipes_location
        session = sql_db.get_session()
        page_uids = [e.id for e in page_emps]

        try:
            teams_presence_map = sql_db.get_teams_presence_daily_map(
                page_uids, s_date_str, e_date_str, include_transitions=False
            )
        except Exception as _tp_err:
            print(f"[Teams Presence] matrix attach skipped: {_tp_err}")

        cals = session.query(DailyUserCalendarModel).filter(
            DailyUserCalendarModel.user_id.in_(page_uids),
            DailyUserCalendarModel.date.between(s_date_str, e_date_str)
        ).all()
        for c in cals:
            cal_map[(c.user_id, c.date)] = c

        # Always resolve IP→office mapping for the page (location labels + WFH override).
        # Full swipe payloads only when include_swipes (export / detail).
        wfh_keys = {
            (c.user_id, c.date)
            for c in cals
            if "wfh" in ((c.status or "").strip().lower())
        }
        swipe_rows = session.query(SignInLogModel).filter(
            SignInLogModel.user_id.in_(page_uids),
            SignInLogModel.date.between(s_date_str, e_date_str),
        ).all() if page_uids else []
        for s in swipe_rows:
            key = (s.user_id, s.date)
            try:
                rich = parse_swipes(s.swipes)
                is_off, loc_name, primary = resolve_swipes_location(rich)
                swipes_map[key] = format_swipes_for_api(rich) if include_swipes else []
                swipe_count_map[key] = len(rich)
                primary_ip_map[key] = primary
                office_anchor_map[key] = bool(is_off)
                office_location_map[key] = loc_name if is_off else "Remote"
            except Exception:
                swipes_map[key] = []
                swipe_count_map[key] = 0
                primary_ip_map[key] = None
                office_anchor_map[key] = False
                office_location_map[key] = "Remote"

        session.close()
    except Exception:
        pass

    # Cache shift rules once per location (avoid per-cell DB/dict churn)
    shift_rules_by_loc: Dict[str, dict] = {}



    matrix_rows: List[EmployeeMatrixRow] = []



    # 5. Compute matrix records ONLY for page_emps (blazing fast, ~80ms!)

    for emp in page_emps:

        upn = emp.email.lower().strip()

        days_map: Dict[str, MatrixCell] = {}

        present_days = 0

        late_days = 0

        wfh_days = 0

        half_days = 0

        total_hours = 0.0



        for day_str in date_list:

            d_obj = datetime.strptime(day_str, "%Y-%m-%d").date()

            is_weekend = d_obj.weekday() >= 5

            day_entries = logs_by_day_user.get(d_obj, {}).get(upn)



            # Check official daily_user_calendar first

            cal = cal_map.get((emp.id, day_str))

            if cal:

                st_raw = (cal.status or "").strip()

                st_lower = st_raw.lower()

                hrs = round(float(cal.active_time or 0.0), 1)



                today_str = ist_today()
                is_ongoing = (day_str == today_str and bool(cal.in_time))

                if "weekend" in st_lower:
                    short_status = "WO"
                elif "wfh" in st_lower:
                    short_status = "WFH"
                    wfh_days += 1
                    present_days += 1
                elif "half" in st_lower:
                    short_status = "HD"
                    half_days += 1
                    present_days += 1
                elif "present" in st_lower:
                    short_status = "P"
                    present_days += 1
                elif "late" in st_lower:
                    short_status = "P"
                    present_days += 1
                elif "leave" in st_lower:
                    short_status = "A"
                elif "holiday" in st_lower:
                    short_status = "WO"
                elif "upcoming" in st_lower or st_lower in ["—", "-"]:
                    short_status = "—"
                else:
                    if day_str == today_str and not cal.in_time:
                        short_status = "—"
                    else:
                        short_status = "A"

                total_hours += hrs

                latest_p = getattr(cal, "latest_pulse", None) or cal.out_time or cal.in_time
                is_cell_late = False
                if cal.in_time:
                    try:
                        p_in = datetime.strptime(cal.in_time.strip(), "%I:%M %p").time()
                        loc = getattr(emp, "office_location", "Mumbai") or "Mumbai"
                        if loc not in shift_rules_by_loc:
                            shift_rules_by_loc[loc] = sql_db.get_shift_rules(loc) or {}
                        s_rules = shift_rules_by_loc[loc]
                        s_start = datetime.strptime(s_rules.get("shift_start") or "09:30:00", "%H:%M:%S").time()
                        s_grace = int(s_rules.get("late_grace_minutes") if s_rules.get("late_grace_minutes") is not None else 15)
                        t_thresh = (datetime.combine(d_obj, s_start) + timedelta(minutes=s_grace)).time()
                        is_cell_late = p_in > t_thresh
                    except Exception:
                        is_cell_late = False
                if is_cell_late:
                    late_days += 1
                user_swipes = swipes_map.get((emp.id, day_str), []) if include_swipes else []
                if include_swipes and not user_swipes and day_entries:
                    from app.utils.swipes import format_swipes_for_api
                    user_swipes = format_swipes_for_api([
                        {"time": dt.strftime("%H:%M:%S"), "ip": lg.ip_address or "", "app": lg.app_display_name or "Microsoft 365"}
                        for dt, lg in day_entries
                    ])
                mapped_loc = office_location_map.get((emp.id, day_str))
                if include_swipes and not user_swipes and cal.in_time:
                    synth_loc = mapped_loc or "Remote"
                    user_swipes = [{"time": cal.in_time, "ip": primary_ip_map.get((emp.id, day_str)), "app": "Microsoft 365", "is_office": office_anchor_map.get((emp.id, day_str), False), "location": synth_loc}]
                    if cal.out_time and cal.out_time != cal.in_time:
                        user_swipes.append({"time": cal.out_time, "ip": primary_ip_map.get((emp.id, day_str)), "app": "Microsoft 365", "is_office": office_anchor_map.get((emp.id, day_str), False), "location": synth_loc})

                # If rich swipes prove any corporate IP, office wins over a stale WFH calendar row
                # (home morning pulse must not keep the day marked Remote).
                anchored_office = office_anchor_map.get((emp.id, day_str), False)
                if anchored_office and short_status == "WFH":
                    short_status = "P"
                    wfh_days = max(0, wfh_days - 1)

                if short_status == "WFH":
                    cell_work_mode, cell_location = "WFH", "Remote"
                elif short_status in ["P", "L", "HD"]:
                    # Prefer IP→shift-mapping office name over Entra officeLocation
                    emp_loc = (emp.office_location or "").strip()
                    if mapped_loc and mapped_loc not in ("Remote", "Default", "Corporate Office"):
                        cell_location = mapped_loc
                    elif emp_loc and emp_loc.lower() != "default":
                        cell_location = emp_loc
                    else:
                        cell_location = "Office"
                    cell_work_mode = "Office"
                elif is_weekend or short_status == "WO":
                    cell_work_mode, cell_location = "N/A", "N/A"
                elif short_status == "—":
                    cell_work_mode, cell_location = "Upcoming", "Upcoming"
                else:
                    cell_work_mode, cell_location = "Absent", "Absent"

                scount = swipe_count_map.get((emp.id, day_str))
                if scount is None:
                    scount = len(user_swipes) if user_swipes else (
                        len(day_entries) if day_entries else (2 if cal.out_time else (1 if cal.in_time else 0))
                    )

                # Office/remote split only on settled days (finalize cron) — never mid-day
                if is_ongoing:
                    oh, rh = 0.0, 0.0
                else:
                    oh = float(getattr(cal, "office_hours", 0.0) or 0.0)
                    rh = float(getattr(cal, "remote_hours", 0.0) or 0.0)
                    if oh <= 0 and rh <= 0 and hrs > 0:
                        if anchored_office or short_status in ("P", "HD", "L"):
                            oh, rh = hrs, 0.0
                        elif short_status == "WFH":
                            oh, rh = 0.0, hrs

                days_map[day_str] = MatrixCell(
                    date=day_str,
                    status=short_status,
                    punch_in=cal.in_time,
                    punch_out=None if is_ongoing else cal.out_time,
                    latest_pulse=latest_p,
                    is_ongoing=is_ongoing,
                    total_hours=hrs,
                    work_mode=cell_work_mode,
                    location=cell_location,
                    primary_ip=primary_ip_map.get((emp.id, day_str)),
                    sign_in_count=int(scount or 0),
                    is_late=is_cell_late,
                    swipes=user_swipes,
                    office_ip_anchored=anchored_office,
                    office_hours=oh,
                    remote_hours=rh,
                    teams_first_active=(teams_presence_map.get((emp.id, day_str)) or {}).get("first_active_at"),
                    teams_last_active=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_active_at"),
                    teams_active_hours=float((teams_presence_map.get((emp.id, day_str)) or {}).get("active_hours") or 0.0),
                    teams_availability=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_availability"),
                    teams_activity=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_activity"),
                )

                continue

            if not day_entries:
                is_future = d_obj > today_date
                is_today = d_obj == today_date

                if is_future or is_today:
                    short_status = "WO" if is_weekend else "—"
                    work_mode = "N/A" if is_weekend else ("Upcoming" if is_future else "Awaiting Sign-In")
                    loc_val = "N/A" if is_weekend else ("Upcoming" if is_future else (emp.office_location or "Pending"))
                else:
                    short_status = "WO" if is_weekend else "A"
                    work_mode = "N/A" if is_weekend else "Absent"
                    loc_val = "N/A" if is_weekend else "Absent"

                days_map[day_str] = MatrixCell(
                    date=day_str,
                    status=short_status,
                    punch_in=None,
                    punch_out=None,
                    latest_pulse=None,
                    is_ongoing=False,
                    total_hours=0.0,
                    work_mode=work_mode,
                    location=loc_val,
                    sign_in_count=0,
                    is_late=False,
                    swipes=[],
                    teams_first_active=(teams_presence_map.get((emp.id, day_str)) or {}).get("first_active_at"),
                    teams_last_active=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_active_at"),
                    teams_active_hours=float((teams_presence_map.get((emp.id, day_str)) or {}).get("active_hours") or 0.0),
                    teams_availability=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_availability"),
                    teams_activity=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_activity"),
                )
                continue



            first_time, first_log = day_entries[0]

            last_time, last_log = day_entries[-1]

            dur_sec = (last_time - first_time).total_seconds()

            gross_hrs = dur_sec / 3600.0

            net_hrs = max(0.0, gross_hrs - lunch_deduction) if gross_hrs >= 5.0 else gross_hrs

            net_hrs = round(net_hrs, 1)



            office_entries = []
            for _, l in day_entries:
                is_o, l_n = resolve_ip_location(l.ip_address, office_ips)
                if is_o:
                    office_entries.append((l.ip_address, l_n))

            if office_entries:
                is_off = True
                prim_ip, loc_name = office_entries[0]
            else:
                ip_counts: Dict[str, int] = {}
                for _, l in day_entries:
                    ip_counts[l.ip_address] = ip_counts.get(l.ip_address, 0) + 1
                prim_ip = max(ip_counts, key=ip_counts.get)
                is_off, loc_name = resolve_ip_location(prim_ip, office_ips)

            short_status, full_status, work_mode = classify_attendance_status(
                first_time=first_time,
                last_time=last_time,
                net_hours=net_hrs,
                is_office=is_off,
                target_date=d_obj,
                shift_start_time=shift_time,
                late_grace_minutes=late_grace_minutes,
                full_day_hours=full_day_hours,
                half_day_hours=half_day_hours,
                today_date=today_date
            )

            if short_status == "WFH":
                wfh_days += 1
                present_days += 1
            elif short_status == "L":
                late_days += 1
                present_days += 1
            elif short_status == "HD":
                half_days += 1
                present_days += 1
            elif short_status == "P":
                present_days += 1

            total_hours += net_hrs

            today_str = ist_today()
            is_ongoing = (day_str == today_str)

            user_swipes = swipes_map.get((emp.id, day_str), []) if include_swipes else []
            if include_swipes and not user_swipes and day_entries:
                from app.utils.swipes import format_swipes_for_api
                user_swipes = format_swipes_for_api([
                    {"time": dt.strftime("%H:%M:%S"), "ip": lg.ip_address or "", "app": lg.app_display_name or "Microsoft 365"}
                    for dt, lg in day_entries
                ])

            days_map[day_str] = MatrixCell(
                date=day_str,
                status=short_status,
                punch_in=first_time.strftime("%I:%M %p"),
                punch_out=None if is_ongoing else last_time.strftime("%I:%M %p"),
                latest_pulse=last_time.strftime("%I:%M %p"),
                is_ongoing=is_ongoing,
                total_hours=net_hrs,
                work_mode=work_mode,
                location=loc_name if is_off else "Remote",
                primary_ip=prim_ip,
                sign_in_count=swipe_count_map.get((emp.id, day_str), len(day_entries) if day_entries else 0),
                is_late=(short_status == "L"),
                swipes=user_swipes,
                office_ip_anchored=bool(is_off),
                teams_first_active=(teams_presence_map.get((emp.id, day_str)) or {}).get("first_active_at"),
                teams_last_active=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_active_at"),
                teams_active_hours=float((teams_presence_map.get((emp.id, day_str)) or {}).get("active_hours") or 0.0),
                teams_availability=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_availability"),
                teams_activity=(teams_presence_map.get((emp.id, day_str)) or {}).get("last_activity"),
            )



        total_hours = round(total_hours, 1)

        avg_hours = round(total_hours / max(1, present_days), 1)



        matrix_rows.append(EmployeeMatrixRow(

            employee=emp,

            days=days_map,

            present_days=present_days,

            late_days=late_days,

            wfh_days=wfh_days,

            half_days=half_days,

            total_hours=total_hours,

            avg_hours=avg_hours

        ))



    return MatrixResponse(

        start_date=s_date_str,

        end_date=e_date_str,

        dates=date_list,

        matrix=matrix_rows,

        total=total_records,

        page=page,

        limit=limit,

        total_pages=total_pages,

        departments=all_departments

    )



def build_matrix_cell_detail(user_id: str, date_str: str) -> Optional[MatrixCell]:
    """
    Full swipe payload for one employee/day — used by matrix cell drawer.
    Same office-priority / Teams rules as the lean matrix list.
    """
    from app.database import sql_db, DailyUserCalendarModel, SignInLogModel, UserModel
    from app.utils.swipes import parse_swipes, format_swipes_for_api, resolve_swipes_location

    session = sql_db.get_session()
    try:
        user = session.query(UserModel).filter_by(id=user_id).first()
        if not user:
            return None
        emp = Employee(
            id=user.id,
            name=user.name,
            email=user.email,
            department=user.department or "",
            role=user.role or "Employee",
            office_location=user.office_location or "Mumbai",
            device_serial_number=getattr(user, "device_serial_number", None),
        )
        cal = (
            session.query(DailyUserCalendarModel)
            .filter_by(user_id=user_id, date=date_str)
            .first()
        )
        swipe_row = (
            session.query(SignInLogModel)
            .filter_by(user_id=user_id, date=date_str)
            .first()
        )
        rich = parse_swipes(swipe_row.swipes) if swipe_row else []
        is_off, mapped_loc, primary = resolve_swipes_location(rich) if rich else (False, "Remote", None)
        user_swipes = format_swipes_for_api(rich) if rich else []
        teams_map = {}
        try:
            teams_map = sql_db.get_teams_presence_daily_map(
                [user_id], date_str, date_str, include_transitions=True
            )
        except Exception:
            teams_map = {}
        tp = teams_map.get((user_id, date_str)) or {}
        from app.services.attendance import evaluate_device_trust
        device_registry = sql_db.get_device_registry_map() or {}

        d_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
        is_weekend = d_obj.weekday() >= 5
        today_str = ist_today()
        is_ongoing = (date_str == today_str and bool(cal and cal.in_time))

        if cal:
            st_raw = (cal.status or "").strip()
            st_lower = st_raw.lower()
            hrs = round(float(cal.active_time or 0.0), 1)
            if "weekend" in st_lower:
                short_status = "WO"
            elif "wfh" in st_lower:
                short_status = "WFH"
            elif "half" in st_lower:
                short_status = "HD"
            elif "present" in st_lower or "late" in st_lower:
                short_status = "P"
            elif "leave" in st_lower or "absent" in st_lower:
                short_status = "A"
            elif "holiday" in st_lower:
                short_status = "WO"
            elif "upcoming" in st_lower or st_lower in ["—", "-"]:
                short_status = "—"
            else:
                short_status = "—" if (date_str == today_str and not cal.in_time) else "A"

            if is_off and short_status == "WFH":
                short_status = "P"

            is_cell_late = False
            if cal.in_time:
                try:
                    p_in = datetime.strptime(cal.in_time.strip(), "%I:%M %p").time()
                    loc = (mapped_loc if is_off and mapped_loc not in ("Remote", "Default") else None) or emp.office_location or "Mumbai"
                    s_rules = sql_db.get_shift_rules(loc) or {}
                    s_start = datetime.strptime(s_rules.get("shift_start") or "09:30:00", "%H:%M:%S").time()
                    s_grace = int(s_rules.get("late_grace_minutes") if s_rules.get("late_grace_minutes") is not None else 15)
                    t_thresh = (datetime.combine(d_obj, s_start) + timedelta(minutes=s_grace)).time()
                    is_cell_late = p_in > t_thresh
                except Exception:
                    is_cell_late = False

            if short_status == "WFH":
                cell_work_mode, cell_location = "WFH", "Remote"
            elif short_status in ["P", "L", "HD"]:
                emp_loc = (emp.office_location or "").strip()
                if is_off and mapped_loc and mapped_loc not in ("Remote", "Default", "Corporate Office"):
                    cell_location = mapped_loc
                elif emp_loc and emp_loc.lower() != "default":
                    cell_location = emp_loc
                else:
                    cell_location = "Office"
                cell_work_mode = "Office"
            elif is_weekend or short_status == "WO":
                cell_work_mode, cell_location = "N/A", "N/A"
            elif short_status == "—":
                cell_work_mode, cell_location = "Upcoming", "Upcoming"
            else:
                cell_work_mode, cell_location = "Absent", "Absent"

            if not user_swipes and cal.in_time:
                synth_loc = cell_location if short_status in ["P", "L", "HD"] else ("Remote" if short_status == "WFH" else cell_location)
                user_swipes = [{
                    "time": cal.in_time,
                    "ip": primary,
                    "app": "Microsoft 365",
                    "is_office": bool(is_off),
                    "location": synth_loc,
                }]
                if cal.out_time and cal.out_time != cal.in_time:
                    user_swipes.append({
                        "time": cal.out_time,
                        "ip": primary,
                        "app": "Microsoft 365",
                        "is_office": bool(is_off),
                        "location": synth_loc,
                    })

            latest_p = getattr(cal, "latest_pulse", None) or cal.out_time or cal.in_time
            if is_ongoing:
                oh, rh = 0.0, 0.0
            else:
                oh = float(getattr(cal, "office_hours", 0.0) or 0.0)
                rh = float(getattr(cal, "remote_hours", 0.0) or 0.0)
                if oh <= 0 and rh <= 0 and hrs > 0:
                    oh, rh = (hrs, 0.0) if is_off else (0.0, hrs)

            trust = evaluate_device_trust(
                rich,
                is_office_day=bool(is_off),
                assigned_serial=getattr(user, "device_serial_number", None),
                signer_upn=getattr(user, "email", None),
                device_registry=device_registry,
            )

            return MatrixCell(
                date=date_str,
                status=short_status,
                punch_in=cal.in_time,
                punch_out=None if is_ongoing else cal.out_time,
                latest_pulse=latest_p,
                is_ongoing=is_ongoing,
                total_hours=hrs,
                work_mode=cell_work_mode,
                location=cell_location,
                primary_ip=primary,
                sign_in_count=len(user_swipes) or (2 if cal.out_time else (1 if cal.in_time else 0)),
                is_late=is_cell_late,
                swipes=user_swipes,
                office_ip_anchored=bool(is_off),
                office_hours=oh,
                remote_hours=rh,
                device_trust_status=trust.get("status"),
                punch_device_name=trust.get("punch_device_name"),
                device_os=trust.get("device_os"),
                buddy_punch_flag=trust.get("flag"),
                teams_first_active=tp.get("first_active_at"),
                teams_last_active=tp.get("last_active_at"),
                teams_active_hours=float(tp.get("active_hours") or 0.0),
                teams_availability=tp.get("last_availability"),
                teams_activity=tp.get("last_activity"),
            )

        # No calendar row
        today_d = ist_now().date()
        if d_obj > today_d or d_obj == today_d:
            short_status = "WO" if is_weekend else "—"
            work_mode = "N/A" if is_weekend else ("Upcoming" if d_obj > today_d else "Awaiting Sign-In")
            loc_val = "N/A" if is_weekend else ("Upcoming" if d_obj > today_d else (emp.office_location or "Pending"))
        else:
            short_status = "WO" if is_weekend else "A"
            work_mode = "N/A" if is_weekend else "Absent"
            loc_val = "N/A" if is_weekend else "Absent"
        trust = evaluate_device_trust(
            rich,
            is_office_day=bool(is_off),
            assigned_serial=getattr(user, "device_serial_number", None),
            signer_upn=getattr(user, "email", None),
            device_registry=device_registry,
        )
        return MatrixCell(
            date=date_str,
            status=short_status,
            punch_in=None,
            punch_out=None,
            latest_pulse=None,
            is_ongoing=False,
            total_hours=0.0,
            work_mode=work_mode,
            location=loc_val,
            primary_ip=primary,
            sign_in_count=len(user_swipes),
            is_late=False,
            swipes=user_swipes,
            office_ip_anchored=bool(is_off),
            device_trust_status=trust.get("status"),
            punch_device_name=trust.get("punch_device_name"),
            device_os=trust.get("device_os"),
            buddy_punch_flag=trust.get("flag"),
            teams_first_active=tp.get("first_active_at"),
            teams_last_active=tp.get("last_active_at"),
            teams_active_hours=float(tp.get("active_hours") or 0.0),
            teams_availability=tp.get("last_availability"),
            teams_activity=tp.get("last_activity"),
        )
    finally:
        session.close()


def generate_analytics_charts(

    target_date_str: str,

    employees: Optional[List[Employee]] = None,

    logs: Optional[List[SignInLog]] = None,

    shift_rules: Optional[dict] = None

) -> AnalyticsCharts:
    """
    Fast calendar-based charts (no full-tenant compute_daily_attendance / swipe flatten).
    `logs` kept for call-site compat but ignored.
    """
    from app.database import sql_db, DailyUserCalendarModel, SignInLogModel, UserModel
    from app.utils.swipes import parse_swipes, swipe_times, resolve_swipes_location
    from collections import defaultdict
    from datetime import time as dtime_cls

    target_date = datetime.strptime(target_date_str, "%Y-%m-%d").date()
    shift_rules = shift_rules or {}
    total_emps_count = len(employees) if employees is not None else 0
    today_str = ist_today()
    is_ongoing_day = target_date_str == today_str
    now_dt = ist_now()

    all_rules_map = sql_db.get_all_shift_rules_map() or {}
    default_rule = all_rules_map.get("Default") or all_rules_map.get("Mumbai") or shift_rules or {}

    def get_rule_cutoff(rule_dict: dict) -> dtime_cls:
        s_str = (rule_dict or {}).get("shift_start", "09:30:00")
        buf = int((rule_dict or {}).get("late_grace_minutes", 15) or 15)
        try:
            st = datetime.strptime(str(s_str).strip(), "%H:%M:%S").time()
        except ValueError:
            try:
                st = datetime.strptime(str(s_str).strip(), "%H:%M").time()
            except ValueError:
                st = dtime_cls(9, 30)
        return (datetime.combine(datetime.today(), st) + timedelta(minutes=buf)).time()

    default_cutoff = get_rule_cutoff(default_rule)

    def parse_in_time(t_str: Optional[str]):
        if not t_str:
            return None
        try:
            return datetime.strptime(t_str.strip(), "%I:%M %p").time()
        except Exception:
            return None

    trend_dates = [target_date - timedelta(days=i) for i in range(13, -1, -1)]
    trend_dates_str = [d.strftime("%Y-%m-%d") for d in trend_dates]

    session = sql_db.get_session()
    try:
        all_cals = (
            session.query(DailyUserCalendarModel)
            .filter(DailyUserCalendarModel.date.in_(trend_dates_str))
            .all()
        )
        if employees is None:
            total_emps_count = session.query(UserModel).count()
        # Peak Sign-In Hours: real Entra/Intune swipe pulses for the selected day only
        day_swipe_rows = (
            session.query(SignInLogModel)
            .filter(SignInLogModel.date == target_date_str)
            .all()
        )
    finally:
        session.close()

    cals_by_date = defaultdict(list)
    for c in all_cals:
        cals_by_date[c.date].append(c)

    # Pulses = every swipe timestamp; Active Staff = unique users in that hour
    # NOT Teams presence — Entra sign-in logs only
    hourly_counts = {f"{h:02d}:00": {"sign_ins": 0, "users": set()} for h in range(24)}
    for row in day_swipe_rows:
        try:
            rich = parse_swipes(row.swipes)
            times = swipe_times(rich)
        except Exception:
            times = []
        if not times:
            continue
        uid = row.user_id
        for t_str in times:
            try:
                hh = int(str(t_str)[:2])
            except Exception:
                continue
            if hh < 0 or hh > 23:
                continue
            h_key = f"{hh:02d}:00"
            hourly_counts[h_key]["sign_ins"] += 1
            hourly_counts[h_key]["users"].add(uid)

    hourly_trend = [
        HourlyDistribution(
            hour=h,
            sign_in_count=data["sign_ins"],
            unique_users=len(data["users"]),
        )
        for h, data in sorted(hourly_counts.items())
        if 6 <= int(h.split(":")[0]) <= 21
    ]

    buckets = {
        "< 4 hrs (Short)": 0,
        "4 - 6 hrs": 0,
        "6 - 8 hrs": 0,
        "8 - 9 hrs (Standard)": 0,
        "> 9 hrs (Extended)": 0,
    }
    wfo_total = 0
    wfh_total = 0
    today_cals = cals_by_date.get(target_date_str, [])
    lunch = float(
        (default_rule or {}).get("auto_lunch_deduction_hours")
        if (default_rule or {}).get("auto_lunch_deduction_hours") is not None
        else getattr(settings, "AUTO_LUNCH_DEDUCTION_HOURS", 0.75)
    )

    # Office-IP map for workplace donut (source of truth = swipe IPs, not calendar label alone)
    office_by_uid = {}
    for row in day_swipe_rows:
        try:
            rich = parse_swipes(row.swipes)
            is_off, _loc, _primary = resolve_swipes_location(rich)
            office_by_uid[row.user_id] = bool(is_off)
        except Exception:
            pass

    for c in today_cals:
        st = (c.status or "").strip().lower()
        if "weekend" in st or "holiday" in st or "absent" in st or "leave" in st:
            continue
        if not c.in_time and "present" not in st and "late" not in st and "wfh" not in st and "half" not in st:
            continue
        hrs = float(c.active_time or 0.0)
        # Ongoing day: calendar active_time is often still near 0 — use punch_in → now
        if is_ongoing_day and c.in_time:
            t_in = parse_in_time(c.in_time)
            if t_in:
                start_dt = datetime.combine(target_date, t_in)
                provisional = max(0.0, (now_dt - start_dt).total_seconds() / 3600.0)
                if provisional >= 5.0:
                    provisional = max(0.0, provisional - lunch)
                # Prefer live elapsed when settled hours look stale
                if hrs < provisional * 0.5 or hrs < 0.5:
                    hrs = round(provisional, 1)
        if hrs < 4.0:
            buckets["< 4 hrs (Short)"] += 1
        elif hrs < 6.0:
            buckets["4 - 6 hrs"] += 1
        elif hrs < 8.0:
            buckets["6 - 8 hrs"] += 1
        elif hrs <= 9.0:
            buckets["8 - 9 hrs (Standard)"] += 1
        else:
            buckets["> 9 hrs (Extended)"] += 1
        # Prefer swipe office-IP; fall back to calendar WFH label
        if c.user_id in office_by_uid:
            if office_by_uid[c.user_id]:
                wfo_total += 1
            else:
                wfh_total += 1
        elif "wfh" in st:
            wfh_total += 1
        else:
            wfo_total += 1

    hours_distribution = [HoursBucket(bucket=b, count=cnt) for b, cnt in buckets.items()]

    daily_trend = []
    for d in trend_dates:
        d_str = d.strftime("%Y-%m-%d")
        is_wk = d.weekday() >= 5
        cals = cals_by_date.get(d_str, [])
        wfo_ontime = wfo_late = wfh_ontime = wfh_late = 0
        for c in cals:
            st = (c.status or "").strip().lower()
            if "weekend" in st or "holiday" in st or "absent" in st or "leave" in st:
                continue
            if not c.in_time and "present" not in st and "late" not in st and "wfh" not in st and "half" not in st:
                continue
            is_wfh = "wfh" in st
            t = parse_in_time(c.in_time)
            ontime = True if t is None else (t <= default_cutoff)
            if "late" in st:
                ontime = False
            if is_wfh:
                if ontime:
                    wfh_ontime += 1
                else:
                    wfh_late += 1
            else:
                if ontime:
                    wfo_ontime += 1
                else:
                    wfo_late += 1
        wfh_n = wfh_ontime + wfh_late
        total_active = wfo_ontime + wfo_late + wfh_n
        absent = 0 if is_wk else max(0, total_emps_count - total_active)
        daily_trend.append({
            "date": d.strftime("%b %d"),
            "full_date": d_str,
            "is_weekend": is_wk,
            "present": wfo_ontime,
            "late": wfo_late,
            "wfh": wfh_n,
            "total_active": total_active,
            "wfo_total": wfo_ontime + wfo_late,
            "all_ontime": wfo_ontime + wfh_ontime,
            "all_late": wfo_late + wfh_late,
            "absent": absent,
        })

    return AnalyticsCharts(
        hourly_trend=hourly_trend,
        hours_distribution=hours_distribution,
        daily_attendance_trend=daily_trend,
        work_mode_split={"Office": wfo_total, "WFH": wfh_total},
    )

