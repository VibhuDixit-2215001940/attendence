from datetime import datetime, date, time, timedelta
from app.utils.helpers import ist_today, ist_now

from typing import List, Dict, Tuple, Optional, Any

import re

from app.models import SignInLog, AttendanceRecord, Employee

from app.config import settings



def parse_datetime(dt_str: str) -> Optional[datetime]:

    """Parse various datetime formats from Intune/Entra exports and Graph API (converts UTC 'Z' to IST +5:30)."""

    if not dt_str:

        return None

    dt_str = str(dt_str).strip()

    

    try:

        clean_str = dt_str.replace('\u202f', ' ').replace('\xa0', ' ')



        # Convert UTC ISO 8601 timestamps from Microsoft Graph to Indian Standard Time (IST = UTC + 5h 30m)

        if clean_str.endswith("Z"):

            base_str = clean_str[:-1]

            for fmt in ["%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M:%S.%f"]:

                try:

                    dt = datetime.strptime(base_str, fmt)

                    return dt + timedelta(hours=5, minutes=30)

                except ValueError:

                    pass



        for fmt in [

            "%Y-%m-%d, %H:%M:%S",
            "%Y-%m-%d, %I:%M:%S %p",
            "%Y-%m-%d %H:%M:%S",
            "%d/%m/%Y, %I:%M:%S %p",

            "%d/%m/%Y, %H:%M:%S",

            "%Y-%m-%dT%H:%M:%SZ",

            "%Y-%m-%dT%H:%M:%S.%fZ",

            "%Y-%m-%d %H:%M:%S",

            "%m/%d/%Y, %I:%M:%S %p",

            "%Y-%m-%dT%H:%M:%S",

            "%Y-%m-%d"

        ]:

            try:

                return datetime.strptime(clean_str, fmt)

            except ValueError:

                pass

    except Exception:

        pass

    return None



import ipaddress

# Dynamic Office IP & Subnet Resolution from Database
_cached_db_networks: Optional[List[Tuple[str, ipaddress.IPv4Network]]] = None
_cached_db_prefixes: Optional[List[Tuple[str, str]]] = None


def get_db_office_rules() -> Tuple[
    List[Tuple[str, ipaddress.IPv4Network]],
    List[Tuple[str, str]],
]:
    """
    Loads corporate office IPs/subnets from location_shift_mapping.
    Skips the backend-only "Default" row so UI labels use real office names.
    """
    global _cached_db_networks, _cached_db_prefixes
    if _cached_db_networks is not None and _cached_db_prefixes is not None:
        return _cached_db_networks, _cached_db_prefixes

    from app.database import sql_db, LocationShiftMappingModel

    networks: List[Tuple[str, ipaddress.IPv4Network]] = []
    prefixes: List[Tuple[str, str]] = []
    # Default-only nets used only as last-resort office detection (never as a UI label)
    default_networks: List[ipaddress.IPv4Network] = []
    default_prefixes: List[str] = []

    try:
        session = sql_db.get_session()
        rules = session.query(LocationShiftMappingModel).all()
        for r in rules:
            loc_name = (r.office_location or "").strip()
            if not loc_name:
                continue
            is_default = loc_name.lower() == "default"
            raw_ips = r.corporate_office_ips or ""
            for token in raw_ips.split(","):
                token = token.strip()
                if not token:
                    continue
                try:
                    if "/" in token or (token.count(".") == 3 and not token.endswith(".")):
                        net = ipaddress.ip_network(token, strict=False)
                        if is_default:
                            default_networks.append(net)
                        else:
                            networks.append((loc_name, net))
                        continue
                except Exception:
                    pass
                if is_default:
                    default_prefixes.append(token)
                else:
                    prefixes.append((loc_name, token))
        # Keep Default nets at end of network list under a sentinel we never surface
        for net in default_networks:
            networks.append(("__default__", net))
        for p in default_prefixes:
            prefixes.append(("__default__", p))
        session.close()
    except Exception as e:
        print(f"[Dynamic DB Subnets Lookup Error]: {e}")

    _cached_db_networks = networks
    _cached_db_prefixes = prefixes
    return _cached_db_networks, _cached_db_prefixes


def invalidate_office_ip_cache():
    """Invalidates the in-memory subnet/IP cache when DB rules are modified."""
    global _cached_db_networks, _cached_db_prefixes
    _cached_db_networks = None
    _cached_db_prefixes = None


def _display_loc_name(loc_name: str) -> str:
    """Never surface backend Default as a UI location label."""
    if not loc_name or loc_name == "__default__" or loc_name.lower() == "default":
        return "Office"
    return loc_name


def resolve_ip_location(ip: str, office_ips: Optional[List[str]] = None) -> Tuple[bool, str]:
    """
    Resolves an IP against location_shift_mapping offices.
    Returns (is_office, location_name) where location_name is a real mapped office
    (e.g. Mumbai, Bangalore) — never "Default".
    Explicit office_ips still gates is_office, but the label always comes from DB mapping when possible.
    """
    if not ip:
        return False, "Remote"

    clean_ip = str(ip).strip()
    db_networks, db_prefixes = get_db_office_rules()

    matched: List[Tuple[int, str]] = []  # (-prefixlen for sort, loc_name)
    try:
        ip_obj = ipaddress.ip_address(clean_ip)
        for loc_name, net in db_networks:
            if ip_obj in net:
                matched.append((-int(net.prefixlen), loc_name))
    except ValueError:
        ip_obj = None

    for loc_name, prefix in db_prefixes:
        if prefix and clean_ip.startswith(prefix):
            # Prefix matches are less specific than exact/CIDR nets
            matched.append((0, loc_name))

    if matched:
        # Most specific CIDR first; among ties prefer a real office over Default sentinel
        matched.sort(key=lambda t: (t[0], 0 if t[1] == "__default__" else -1, t[1]))
        return True, _display_loc_name(matched[0][1])

    # Fallback: caller-supplied IP list (legacy / single-rule) — office yes/no only
    if office_ips is not None:
        for item in office_ips:
            item = str(item).strip()
            if not item:
                continue
            if ip_obj is not None:
                try:
                    if "/" in item or (item.count(".") == 3 and not item.endswith(".")):
                        net = ipaddress.ip_network(item, strict=False)
                        if ip_obj in net:
                            return True, "Office"
                except Exception:
                    pass
            if clean_ip.startswith(item):
                return True, "Office"

    return False, "Remote"


def is_office_ip(ip: str, office_ips: Optional[List[str]] = None) -> bool:
    """Returns True if IP matches any corporate office subnet or IP prefix from DB."""
    is_office, _ = resolve_ip_location(ip, office_ips)
    return is_office


_UUID_DEVICE_ID = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.I,
)


def _bare_serial_token(value: Optional[str]) -> str:
    """Strip 'SERIAL (Model)' down to the serial token for comparisons."""
    v = (value or "").strip()
    if not v:
        return ""
    return v.split("(")[0].strip()


def _looks_like_hardware_serial(value: Optional[str]) -> bool:
    """Graph deviceDetail.deviceId is usually an Azure GUID — not comparable to Intune serial."""
    v = _bare_serial_token(value)
    if not v or _UUID_DEVICE_ID.match(v):
        return False
    # Hardware serials are typically short alphanumerics, not opaque GUIDs
    return 4 <= len(v) <= 32


def _serial_matches(assigned_serial: str, device_id: Optional[str]) -> bool:
    """True only when both sides look like hardware serials and overlap."""
    a = (assigned_serial or "").strip().lower()
    d = (device_id or "").strip().lower()
    if not a or not d:
        return False
    if not _looks_like_hardware_serial(a) or not _looks_like_hardware_serial(d):
        return False
    a_bare = _bare_serial_token(a).lower()
    d_bare = _bare_serial_token(d).lower()
    return a_bare in d_bare or d_bare in a_bare or a in d or d in a


def _norm_upn(value: Optional[str]) -> Optional[str]:
    v = (value or "").strip().lower()
    return v or None


def evaluate_device_trust(
    pulses: List[Dict[str, Any]],
    *,
    is_office_day: bool,
    assigned_serial: Optional[str] = None,
    signer_upn: Optional[str] = None,
    device_registry: Optional[Dict[str, dict]] = None,
) -> Dict[str, Any]:
    """
    Day-level device trust from Entra swipe pulses (worst wins).

    Two production lanes:
      - buddy_punch: signer UPN ≠ Intune device owner (via azureADDeviceId join)
      - compliance: non-compliant / unmanaged / remote mobile / serial mismatch

    status: trusted | flagged_unmanaged | unverified
    """
    assigned = (assigned_serial or "").strip() or None
    signer = _norm_upn(signer_upn)
    registry = device_registry or {}
    display_os = None
    display_id = None
    display_owner = None
    display_owner_label = None
    saw_compliant_true = False
    flag_type = None
    flag_detail = None
    flag_category = "compliance"
    flag_extra: Dict[str, Any] = {}
    anomaly = None

    for p in pulses or []:
        os_name = (p.get("device_os") or "").strip() or None
        if os_name and not display_os:
            display_os = os_name
        did = (p.get("device_id") or "").strip() or None
        if did and not display_id:
            display_id = did

        c = p.get("is_compliant") if "is_compliant" in p else None
        m = p.get("is_managed") if "is_managed" in p else None

        # --- Lane A: Buddy punch (prefer owner snapshotted on the swipe) ---
        owner_upn = _norm_upn(p.get("device_owner_upn"))
        owner_label = (p.get("device_owner_label") or "").strip() or None
        # Live registry only fills gaps (legacy swipes without a snapshot)
        if did and not owner_upn:
            meta = registry.get(did.lower()) or registry.get(did)
            if meta:
                owner_upn = _norm_upn(meta.get("owner_upn"))
                owner_label = (
                    (meta.get("serial_label") or "").strip()
                    or owner_label
                )
        if owner_upn and not display_owner:
            display_owner = owner_upn
            display_owner_label = owner_label

        if signer and owner_upn and signer != owner_upn:
            flag_type = "Buddy punch suspected"
            flag_category = "buddy_punch"
            flag_detail = (
                f"{signer} signed in on a device owned by {owner_upn}"
                + (f" ({owner_label})" if owner_label else "")
            )
            anomaly = f"Buddy punch alert: signer {signer} ≠ device owner {owner_upn}"
            flag_extra = {
                "device_owner_upn": owner_upn,
                "device_owner_label": owner_label,
                "signer_upn": signer,
            }
            break

        # --- Lane B: Compliance ---
        if c is False:
            flag_type = "Non-compliant device"
            flag_category = "compliance"
            flag_detail = f"Graph reported non-compliant ({os_name or 'unknown OS'})"
            anomaly = f"Device compliance alert: non-compliant ({os_name or 'unknown OS'})"
            break
        if m is False:
            flag_type = "Unmanaged device"
            flag_category = "compliance"
            flag_detail = f"Graph reported unmanaged endpoint ({os_name or 'unknown OS'})"
            anomaly = f"Device compliance alert: unmanaged ({os_name or 'unknown OS'})"
            break
        if (not is_office_day) and os_name and any(k in os_name.lower() for k in ("ios", "android", "mobile")):
            flag_type = "Remote mobile sign-in"
            flag_category = "compliance"
            flag_detail = f"Authenticated via {os_name} outside office IP"
            anomaly = f"Device compliance alert: remote mobile ({os_name})"
            break
        # Only flag mismatch when Graph gave a serial-like id (never Azure device GUID vs Intune serial)
        if (
            assigned
            and did
            and _looks_like_hardware_serial(did)
            and not _serial_matches(assigned, did)
        ):
            flag_type = "Assigned device mismatch"
            flag_category = "compliance"
            flag_detail = f"Sign-in device does not match assigned serial {assigned}"
            anomaly = f"Device compliance alert: assigned serial mismatch ({assigned})"
            break
        if c is True:
            saw_compliant_true = True

    if flag_type:
        punch_name = display_os or flag_type
        if flag_category == "buddy_punch":
            punch_name = display_owner_label or display_owner or display_os or flag_type
        return {
            "status": "flagged_unmanaged",
            "punch_device_name": punch_name,
            "punch_device_id": display_id or assigned,
            "device_os": display_os,
            "intune_compliant": False,
            "flag": {
                "type": flag_type,
                "category": flag_category,
                "host_employee": flag_detail or flag_type,
                "delta": display_os or "",
                "confidence": (
                    "Intune azureADDeviceId → owner UPN"
                    if flag_category == "buddy_punch"
                    else "Graph deviceDetail"
                ),
                **flag_extra,
            },
            "anomaly": anomaly,
        }

    if saw_compliant_true:
        label_os = display_os or "Enrolled device"
        name = f"{assigned} · {label_os}" if assigned else f"Compliant managed device ({label_os})"
        return {
            "status": "trusted",
            "punch_device_name": name,
            "punch_device_id": display_id or assigned,
            "device_os": display_os,
            "intune_compliant": True,
            "flag": None,
            "anomaly": None,
        }

    unverified_name = "Unverified device telemetry"
    if display_os:
        unverified_name = f"Unverified ({display_os})"
    elif assigned:
        unverified_name = f"Assigned {assigned} · telemetry incomplete"
    return {
        "status": "unverified",
        "punch_device_name": unverified_name,
        "punch_device_id": display_id or assigned,
        "device_os": display_os,
        "intune_compliant": False,
        "flag": None,
        "anomaly": None,
    }


def classify_attendance_status(
    first_time: Optional[datetime],
    last_time: Optional[datetime],
    net_hours: float,
    is_office: bool,
    target_date: date,
    shift_start_time: time,
    late_grace_minutes: int,
    full_day_hours: float,
    half_day_hours: float,
    today_date: Optional[date] = None
) -> Tuple[str, str, str]:
    """
    Evaluates attendance status based on confirmed precedence:
    Returns (short_status, full_status, work_mode):
    - short_status: 'P' | 'L' | 'HD' | 'WFH' | 'A' | 'WO' | '—'
    - full_status: 'Present' | 'Late' | 'Half-Day' | 'WFH' | 'Absent' | 'Weekend' | 'Upcoming'
    - work_mode: 'Office' | 'WFH' | 'Absent' | 'Upcoming' | 'Awaiting Sign-In' | 'N/A'
    """
    if today_date is None:
        today_date = ist_now().date()

    is_future = target_date > today_date
    is_today = target_date == today_date
    is_weekend = target_date.weekday() >= 5

    # 1. Future date
    if is_future:
        return "—", "Upcoming", ("N/A" if is_weekend else "Upcoming")

    # 2. 0 pulses loaded
    if not first_time or not last_time:
        if is_weekend:
            return "WO", "Weekend", "N/A"
        if is_today:
            return "—", "Awaiting Sign-In", "Awaiting Sign-In"
        return "A", "Absent", "Absent"

    # 3. Weekend handling: Weekend is scheduled off.
    # Incidental remote pulses on a weekend must NEVER turn into Green 'Present' in office!
    # Only approved in-office shifts (is_office == True and >= half_day_hours) are marked Overtime.
    if is_weekend:
        if is_office and net_hours >= half_day_hours:
            return "P", "Present (Overtime)", "Office"
        else:
            return "WO", "Weekend", ("Office" if is_office else "N/A")

    # 4. Ongoing Day (Today) with activity:
    # Live shifts are in progress: never prematurely label as Absent or Half-Day!
    # Official settlement occurs via EOD cron at day's conclusion.
    if is_today:
        if not is_office:
            return "WFH", "WFH (Active)", "WFH"
        else:
            return "P", "Present (Active)", "Office"

    # 5. Concluded Past Workday (Calculated strictly as per shift rules from DB):
    # Remote/WFH swipes are strictly WFH (punctuality recorded in anomalies / card drawer)
    if not is_office:
        return "WFH", "WFH", "WFH"

    # Corporate Office IP hierarchy:
    if net_hours >= full_day_hours:
        return "P", "Present", "Office"
    elif net_hours >= half_day_hours:
        return "HD", "Half-Day", "Office"
    else:
        # Under minimum half-day requirement: sinks to Absent
        return "A", "Absent", "Office"



def compute_daily_attendance(

    logs: List[SignInLog],

    employees: List[Employee],

    target_date_str: str,

    shift_rules: Optional[dict] = None

) -> List[AttendanceRecord]:

    """

    Computes attendance records for all employees dynamically using SQL shift rules.

    """

    from app.database import sql_db
    all_rules_map = sql_db.get_all_shift_rules_map()
    default_rule = all_rules_map.get("Default") or all_rules_map.get("Mumbai") or {}
    device_registry = sql_db.get_device_registry_map() or {}

    rules = shift_rules or default_rule
    office_ips = rules.get("office_ips") or None
    shift_start_str = rules.get("shift_start") or "09:30:00"
    late_grace_minutes = int(rules.get("late_grace_minutes") if rules.get("late_grace_minutes") is not None else 15)
    full_day_hours = float(rules.get("full_day_hours") if rules.get("full_day_hours") is not None else 8.0)
    half_day_hours = float(rules.get("half_day_hours") if rules.get("half_day_hours") is not None else 4.0)
    lunch_deduction = float(rules.get("auto_lunch_deduction_hours") if rules.get("auto_lunch_deduction_hours") is not None else 0.75)



    target_date = datetime.strptime(target_date_str, "%Y-%m-%d").date()
    today_date = ist_now().date()
    is_future = target_date > today_date
    is_weekend = target_date.weekday() >= 5 # 5=Sat, 6=Sun

    

    # Filter successful logs for target date

    day_logs_by_user: Dict[str, List[SignInLog]] = {}

    for log in logs:

        dt = parse_datetime(log.created_date_time)

        if dt and dt.date() == target_date:

            upn = log.user_principal_name.lower().strip()

            if upn not in day_logs_by_user:

                day_logs_by_user[upn] = []

            day_logs_by_user[upn].append(log)

            

    try:

        shift_time = datetime.strptime(shift_start_str, "%H:%M:%S").time()

    except ValueError:

        try:

            shift_time = datetime.strptime(shift_start_str, "%H:%M").time()

        except ValueError:

            shift_time = time(9, 30)



    shift_start_dt = datetime.combine(target_date, shift_time)

    late_threshold = shift_start_dt + timedelta(minutes=late_grace_minutes)

    

    records: List[AttendanceRecord] = []

    teams_presence_map = {}
    calendar_by_uid = {}
    try:
        from app.database import sql_db as _sql_db, DailyUserCalendarModel
        page_ids = [e.id for e in employees]
        teams_presence_map = _sql_db.get_teams_presence_daily_map(
            page_ids, target_date_str, target_date_str
        )
        _sess = _sql_db.get_session()
        try:
            for c in (
                _sess.query(DailyUserCalendarModel)
                .filter(
                    DailyUserCalendarModel.user_id.in_(page_ids),
                    DailyUserCalendarModel.date == target_date_str,
                )
                .all()
            ):
                calendar_by_uid[c.user_id] = c
        finally:
            _sess.close()
    except Exception:
        teams_presence_map = {}
        calendar_by_uid = {}

    for emp in employees:

        upn = emp.email.lower().strip()

        user_logs = day_logs_by_user.get(upn, [])

        

        if not user_logs:
            # Check if Teams presence or daily calendar recorded activity today
            tp_entry = teams_presence_map.get((emp.id, target_date_str))
            cal_row = calendar_by_uid.get(emp.id)
            tp_first = tp_entry.get("first_active_at") if tp_entry else None
            in_val = (cal_row.in_time if cal_row and cal_row.in_time else None) or tp_first

            if in_val and (target_date == today_date or (cal_row and cal_row.in_time)):
                is_off = bool(cal_row and cal_row.status == "Present")
                status = "Present" if is_off else "WFH"
                wm = "Office" if is_off else "WFH"
                # Prefer a real shift-mapping office name over Entra officeLocation free-text
                mapped = (emp.office_location or "").strip()
                if is_off:
                    loc = mapped if mapped and mapped.lower() != "default" and mapped in all_rules_map else "Office"
                else:
                    loc = "Remote"
                total_h = float(cal_row.active_time or 0.0) if cal_row else float((tp_entry or {}).get("active_hours") or 0.0)
                hrs = int(total_h)
                mins = int((total_h - hrs) * 60)
                records.append(AttendanceRecord(
                    employee_id=emp.id,
                    employee_name=emp.name,
                    department=emp.department,
                    date=target_date_str,
                    punch_in=in_val,
                    punch_out=None if target_date == today_date else (cal_row.out_time if cal_row else None),
                    latest_pulse=in_val,
                    is_ongoing=(target_date_str == ist_today()),
                    total_hours=total_h,
                    working_hours_formatted=f"{hrs}h {mins}m",
                    status=status,
                    work_mode=wm,
                    primary_location=loc,
                    primary_ip=None,
                    sign_ins_count=0,
                    anomalies=[],
                    teams_first_active=(tp_entry or {}).get("first_active_at"),
                    teams_last_active=(tp_entry or {}).get("last_active_at"),
                    teams_active_hours=float((tp_entry or {}).get("active_hours") or 0.0),
                    teams_availability=(tp_entry or {}).get("last_availability"),
                    teams_activity=(tp_entry or {}).get("last_activity"),
                ))
                continue

            if is_weekend:
                status = "Weekend"
                wm = "N/A"
                loc = "N/A"
            elif is_future:
                status = "Upcoming"
                wm = "Upcoming"
                loc = "Upcoming"
            elif target_date == today_date:
                status = "Awaiting Sign-In"
                wm = "Awaiting Sign-In"
                loc = emp.office_location or "Pending"
            else:
                status = "Absent"
                wm = "Absent"
                loc = "Absent"

            records.append(AttendanceRecord(
                employee_id=emp.id,
                employee_name=emp.name,
                department=emp.department,
                date=target_date_str,
                punch_in=None,
                punch_out=None,
                latest_pulse=None,
                is_ongoing=(target_date_str == ist_today()),
                total_hours=0.0,
                working_hours_formatted="0h 0m",
                status=status,
                work_mode=wm,
                primary_location=loc,
                primary_ip=None,
                sign_ins_count=0,
                anomalies=[]
            ))
            continue

            

        # Sort logs chronologically

        parsed_logs_with_time: List[Tuple[datetime, SignInLog]] = []

        for l in user_logs:

            parsed_dt = parse_datetime(l.created_date_time)

            if parsed_dt:

                parsed_logs_with_time.append((parsed_dt, l))

        parsed_logs_with_time.sort(key=lambda x: x[0])

        

        if not parsed_logs_with_time:

            continue

            

        first_time, first_log = parsed_logs_with_time[0]

        last_time, last_log = parsed_logs_with_time[-1]

        

        # Calculate working duration

        duration_seconds = (last_time - first_time).total_seconds()

        gross_hours = duration_seconds / 3600.0

        

        # Determine office vs WFH:
        office_pulses = []
        for _, log in parsed_logs_with_time:
            ip = log.ip_address
            is_off, l_name = resolve_ip_location(ip, office_ips)
            if is_off:
                office_pulses.append((ip, l_name))

        if office_pulses:
            is_office = True
            primary_ip, loc_name = office_pulses[0]
        else:
            ip_counts: Dict[str, int] = {}
            for _, log in parsed_logs_with_time:
                ip = log.ip_address
                ip_counts[ip] = ip_counts.get(ip, 0) + 1
            primary_ip = max(ip_counts, key=ip_counts.get)
            is_office, loc_name = resolve_ip_location(primary_ip, office_ips)

        # Always prefer IP→shift-mapping office name (never Default / generic Corporate Office)
        if is_office:
            location_name = loc_name if loc_name and loc_name.lower() != "default" else "Office"
        else:
            location_name = "Remote"

        # Dynamically fetch shift rules for the employee's resolved office location from location_shift_mapping
        target_loc = loc_name if is_office else (emp.office_location or "Default")
        emp_rules = all_rules_map.get(target_loc) or all_rules_map.get(emp.office_location) or default_rule

        emp_shift_start_str = emp_rules.get("shift_start") or "09:30:00"
        emp_late_grace = int(emp_rules.get("late_grace_minutes", 15))
        emp_full_day = float(emp_rules.get("full_day_hours", 8.0))
        emp_half_day = float(emp_rules.get("half_day_hours", 4.0))
        emp_lunch = float(emp_rules.get("auto_lunch_deduction_hours", 0.75))

        # Dynamic net hours calculation with location-specific lunch deduction
        if gross_hours >= 5.0:
            net_hours = max(0.0, gross_hours - emp_lunch)
        else:
            net_hours = gross_hours

        # Format hours display
        hrs = int(net_hours)
        mins = int((net_hours - hrs) * 60)
        formatted_duration = f"{hrs}h {mins}m"

        try:
            emp_shift_time = datetime.strptime(emp_shift_start_str, "%H:%M:%S").time()
        except ValueError:
            try:
                emp_shift_time = datetime.strptime(emp_shift_start_str, "%H:%M").time()
            except ValueError:
                emp_shift_time = time(9, 30)

        emp_shift_start_dt = datetime.combine(target_date, emp_shift_time)
        emp_late_threshold = emp_shift_start_dt + timedelta(minutes=emp_late_grace)

        # Check Teams presence first_active_at for dual-source earliest sign-in
        tp_entry = teams_presence_map.get((emp.id, target_date_str))
        tp_first_dt = None
        if tp_entry and tp_entry.get("first_active_at"):
            from app.services.day_fusion import _parse_display
            c_clock = _parse_display(tp_entry.get("first_active_at"))
            if c_clock:
                tp_first_dt = datetime.combine(target_date, c_clock.time())

        # Effective earliest first sign-in: minimum of Entra sign-in and Teams presence first active
        effective_first_time = min([t for t in (first_time, tp_first_dt) if t])

        # Punctuality: never flag Late on weekends / scheduled day-off
        anomalies = []
        is_late = (not is_weekend) and (effective_first_time > emp_late_threshold)
        if is_late:
            anomalies.append(f"Late check-in at {effective_first_time.strftime('%I:%M %p')}")

        if is_office and not (target_date == today_date) and not is_weekend and net_hours < emp_half_day:
            anomalies.append(f"Under minimum half-day requirement ({round(net_hours, 1)}h < {emp_half_day}h)")

        # Check for interrupted/failure logs
        failures = [l for _, l in parsed_logs_with_time if l.status in ["Failure", "Interrupted"]]
        if failures:
            anomalies.append(f"{len(failures)} sign-in authentication challenge(s)")

        _, status, work_mode = classify_attendance_status(
            first_time=first_time,
            last_time=last_time,
            net_hours=net_hours,
            is_office=is_office,
            target_date=target_date,
            shift_start_time=emp_shift_time,
            late_grace_minutes=emp_late_grace,
            full_day_hours=emp_full_day,
            half_day_hours=emp_half_day,
            today_date=today_date
        )

            

        # Build rich swipe payload (IP/app + deviceDetail when present on flattened logs)
        from app.utils.swipes import format_swipes_for_api
        rich_for_api = []
        for dt_i, log_i in parsed_logs_with_time:
            pulse = {
                "time": dt_i.strftime("%H:%M:%S"),
                "ip": log_i.ip_address or "",
                "app": log_i.app_display_name or "Microsoft 365",
            }
            if getattr(log_i, "device_os", None):
                pulse["device_os"] = log_i.device_os
            if getattr(log_i, "is_compliant", None) is not None:
                pulse["is_compliant"] = log_i.is_compliant
            if getattr(log_i, "is_managed", None) is not None:
                pulse["is_managed"] = log_i.is_managed
            did = getattr(log_i, "device_id", None)
            if did:
                pulse["device_id"] = did
            # Prefer ownership snapshotted on the swipe at ingest; only fill gaps from live registry
            stored_owner = getattr(log_i, "device_owner_upn", None) or None
            stored_label = getattr(log_i, "device_owner_label", None) or None
            if stored_owner:
                pulse["device_owner_upn"] = stored_owner
            if stored_label:
                pulse["device_owner_label"] = stored_label
            if did and (not stored_owner or not stored_label):
                meta = device_registry.get(str(did).strip().lower())
                if meta:
                    if not stored_owner and meta.get("owner_upn"):
                        pulse["device_owner_upn"] = meta["owner_upn"]
                    if not stored_label and meta.get("serial_label"):
                        pulse["device_owner_label"] = meta["serial_label"]
            rich_for_api.append(pulse)
        swipe_events = format_swipes_for_api(rich_for_api)

        # Day-level trust: buddy-punch (owner join) + compliance (worst pulse wins)
        assigned_serial = getattr(emp, "device_serial_number", None) or None
        trust = evaluate_device_trust(
            rich_for_api,
            is_office_day=bool(is_office),
            assigned_serial=assigned_serial,
            signer_upn=getattr(emp, "email", None),
            device_registry=device_registry,
        )
        device_trust_status = trust["status"]
        punch_device_id = trust.get("punch_device_id")
        punch_device_name = trust.get("punch_device_name")
        buddy_flag = trust.get("flag")
        device_os_val = trust.get("device_os")
        intune_compliant_val = bool(trust.get("intune_compliant"))
        if trust.get("anomaly"):
            anomalies.append(trust["anomaly"])
        assigned_device_id = assigned_serial
        # Serial from Intune often already includes model, e.g. "JK8LC44 (Latitude 3450)"
        assigned_device_name = assigned_serial or "No assigned Intune serial"

        # Dual-source earliest sign-in (Entra sign-in + Teams presence first active)
        is_live = target_date_str == ist_today()
        punch_in = effective_first_time.strftime("%I:%M %p")
        punch_out = None if is_live else last_time.strftime("%I:%M %p")
        latest_pulse = last_time.strftime("%I:%M %p")
        total_hrs = round(net_hours, 2)
        office_hrs = 0.0
        remote_hrs = 0.0
        cal_row = calendar_by_uid.get(emp.id)
        if cal_row and cal_row.in_time:
            from app.services.day_fusion import _parse_display, _fmt_display
            c_dt = _parse_display(cal_row.in_time)
            eff_dt = _parse_display(punch_in)
            if c_dt and eff_dt:
                punch_in = _fmt_display(min(c_dt, eff_dt))
            elif c_dt:
                punch_in = cal_row.in_time
            punch_out = None if is_live else cal_row.out_time
            latest_pulse = cal_row.latest_pulse or latest_pulse
            total_hrs = float(cal_row.active_time or total_hrs)
            if not is_live:
                office_hrs = float(getattr(cal_row, "office_hours", 0.0) or 0.0)
                remote_hrs = float(getattr(cal_row, "remote_hours", 0.0) or 0.0)
            if cal_row.status and str(cal_row.status).strip():
                st_c = str(cal_row.status).strip()
                if st_c == "WFH":
                    status, work_mode, location_name = "WFH", "WFH", "Remote"
                elif st_c in ("Present", "Half Day", "Late"):
                    if st_c == "Half Day":
                        status = "Half-Day"
                    elif "Late" in (anomalies[0] if anomalies else ""):
                        pass
                    else:
                        status = "Present" if not is_live else status
                    work_mode = "Office" if is_office else work_mode
        elif not is_live:
            try:
                from app.services.day_fusion import fuse_day_telemetry
                from app.config import settings as _cfg
                if getattr(_cfg, "ENABLE_PRESENCE_HOUR_FUSION", True):
                    fused = fuse_day_telemetry(
                        target_date_str,
                        rich_for_api,
                        teams_presence_map.get((emp.id, target_date_str)),
                        {"half_day_hours": emp_half_day, "auto_lunch_deduction_hours": emp_lunch},
                        is_ongoing=False,
                    )
                    punch_in = fused.in_time or punch_in
                    punch_out = fused.out_time
                    latest_pulse = fused.latest_pulse or latest_pulse
                    total_hrs = fused.active_time
                    office_hrs = fused.office_hours
                    remote_hrs = fused.remote_hours
            except Exception:
                if is_office:
                    office_hrs = total_hrs
                else:
                    remote_hrs = total_hrs

        if is_live:
            office_hrs = 0.0
            remote_hrs = 0.0
        elif office_hrs <= 0 and remote_hrs <= 0 and total_hrs > 0:
            if is_office:
                office_hrs = total_hrs
            else:
                remote_hrs = total_hrs

        # Late vs displayed punch_in (Entra first on live day; fused effective in on settled days)
        anomalies = [a for a in anomalies if "Late check-in" not in (a or "")]
        try:
            eff_in_clock = datetime.strptime(str(punch_in).strip(), "%I:%M %p")
            eff_in_dt = datetime.combine(target_date, eff_in_clock.time())
            is_late = (not is_weekend) and (eff_in_dt > emp_late_threshold)
            if is_late:
                anomalies.insert(0, f"Late check-in at {punch_in}")
            elif not is_late and status not in ("WFH", "WFH (Active)", "Half-Day", "Absent", "Weekend"):
                _, status, work_mode = classify_attendance_status(
                    first_time=eff_in_dt,
                    last_time=last_time,
                    net_hours=total_hrs,
                    is_office=is_office,
                    target_date=target_date,
                    shift_start_time=emp_shift_time,
                    late_grace_minutes=emp_late_grace,
                    full_day_hours=emp_full_day,
                    half_day_hours=emp_half_day,
                    today_date=today_date,
                )
        except Exception:
            pass

        hrs_i = int(total_hrs)
        mins_i = int(round((total_hrs - hrs_i) * 60))
        formatted_duration = f"{hrs_i}h {mins_i}m"

        records.append(AttendanceRecord(
            employee_id=emp.id,
            employee_name=emp.name,
            department=emp.department,
            date=target_date_str,
            punch_in=punch_in,
            punch_out=punch_out,
            latest_pulse=latest_pulse,
            is_ongoing=(target_date_str == ist_today()),
            total_hours=total_hrs,
            working_hours_formatted=formatted_duration,
            status=status,
            work_mode=work_mode,
            primary_location=location_name,
            primary_ip=primary_ip,
            sign_ins_count=len(parsed_logs_with_time),
            anomalies=anomalies,
            device_trust_status=device_trust_status,
            punch_device_id=punch_device_id,
            punch_device_name=punch_device_name,
            assigned_device_id=assigned_device_id,
            assigned_device_name=assigned_device_name,
            device_os=device_os_val,
            intune_compliant=intune_compliant_val,
            buddy_punch_flag=buddy_flag,
            swipes=swipe_events,
            office_ip_anchored=bool(is_office and primary_ip),
            office_hours=office_hrs,
            remote_hours=remote_hrs,
            teams_first_active=(teams_presence_map.get((emp.id, target_date_str)) or {}).get("first_active_at"),
            teams_last_active=(teams_presence_map.get((emp.id, target_date_str)) or {}).get("last_active_at"),
            teams_active_hours=float((teams_presence_map.get((emp.id, target_date_str)) or {}).get("active_hours") or 0.0),
            teams_availability=(teams_presence_map.get((emp.id, target_date_str)) or {}).get("last_availability"),
            teams_activity=(teams_presence_map.get((emp.id, target_date_str)) or {}).get("last_activity"),
        ))

        

    return records





def compute_personal_attendance(

    identifier: str,

    target_date_str: str,

    employees: List[Employee],

    logs: List[SignInLog],

    shift_rules: Optional[dict] = None

) -> Optional[dict]:

    """

    Computes an individual employee's self-service attendance view (greytHR style),

    including today's punch card, month-to-date calendar records, summary metrics,

    and their personal Intune sign-in activity.

    """

    clean_id = identifier.strip().lower()

    emp = next((e for e in employees if e.id.lower() == clean_id or e.email.lower() == clean_id), None)

    if not emp:

        return None



    # Filter logs belonging strictly to this employee

    user_upn = emp.email.lower().strip()

    emp_logs = [l for l in logs if l.user_principal_name.lower().strip() == user_upn]



    # Generate daily records for the current month up to target_date_str

    try:

        target_dt = datetime.strptime(target_date_str, "%Y-%m-%d")

    except ValueError:

        target_dt = datetime.now()

        target_date_str = ist_today()



    start_month_dt = datetime(2026, 11, 11) if (target_dt.year == 2026 and target_dt.month == 11) else datetime(target_dt.year, target_dt.month, 1)

    

    monthly_records: List[AttendanceRecord] = []

    curr = start_month_dt

    while curr.date() <= target_dt.date():

        d_str = curr.strftime("%Y-%m-%d")

        daily_for_all = compute_daily_attendance(emp_logs, [emp], d_str, shift_rules)

        if daily_for_all:

            monthly_records.append(daily_for_all[0])

        curr += timedelta(days=1)



    today_record = next((r for r in monthly_records if r.date == target_date_str), None)

    today_str = datetime.now().strftime("%Y-%m-%d")

    # Summary metrics derived strictly from real computed records
    def _is_weekend_or_off(r: AttendanceRecord) -> bool:
        st = (r.status or "").lower()
        if "weekend" in st or "holiday" in st or st in ["wo", "week off"]:
            return True
        try:
            return datetime.strptime(r.date, "%Y-%m-%d").weekday() >= 5
        except Exception:
            return False

    def _is_late(r: AttendanceRecord) -> bool:
        # Day-off / weekend pulses are incidental — never count as Late
        if _is_weekend_or_off(r):
            return False
        if r.status == "Late":
            return True
        return any("Late check-in" in (a or "") for a in (r.anomalies or []))

    def _is_attended(r: AttendanceRecord) -> bool:
        if not r.punch_in:
            return False
        return r.status not in ["Absent", "Weekend", "Awaiting Sign-In", "Upcoming", "—"]

    attended = [r for r in monthly_records if _is_attended(r)]
    late_list = [r for r in attended if _is_late(r)]
    half_list = [r for r in attended if r.status in ["Half-Day", "Half Day"]]
    wfh_list = [r for r in attended if r.work_mode == "WFH" or str(r.status).startswith("WFH")]

    # Exclude ongoing today from sealed hour totals (punch-out not finalized yet)
    sealed_for_hours = [r for r in attended if r.date != today_str or not r.is_ongoing]
    total_hours = sum(r.total_hours for r in sealed_for_hours)
    avg_hours = round(total_hours / max(1, len(sealed_for_hours)), 1)
    punctuality_pct = round(((len(attended) - len(late_list)) / max(1, len(attended))) * 100, 1)



    # Sort recent logs (latest first)

    def parse_log_sort_key(l: SignInLog):

        dt = parse_datetime(l.created_date_time)

        return dt or datetime.min



    sorted_logs = sorted(emp_logs, key=parse_log_sort_key, reverse=True)[:25]



    return {

        "employee": emp,

        "today_record": today_record,

        "monthly_records": monthly_records,

        "total_days": len(monthly_records),

        "present_days": len(attended),

        "late_days": len(late_list),

        "half_days": len(half_list),

        "wfh_days": len(wfh_list),

        "total_hours": round(total_hours, 1),

        "avg_hours": avg_hours,

        "punctuality_pct": punctuality_pct,

        "recent_logs": sorted_logs

    }



