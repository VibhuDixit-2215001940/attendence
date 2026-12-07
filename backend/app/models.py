from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, date

class SignInLog(BaseModel):
    id: str
    created_date_time: str
    user_principal_name: str
    user_display_name: str
    app_display_name: str
    status: str  # Success, Interrupted, Failure
    error_code: int = 0
    failure_reason: Optional[str] = None
    ip_address: str
    city: Optional[str] = "Delhi"
    country: Optional[str] = "India"
    is_interactive: bool = True
    device_os: Optional[str] = None
    is_compliant: Optional[bool] = None  # None = Graph deviceDetail missing (unverified)
    is_managed: Optional[bool] = None
    device_id: Optional[str] = None
    # Snapshotted at swipe ingest from Intune registry (historical buddy-punch safe)
    device_owner_upn: Optional[str] = None
    device_owner_label: Optional[str] = None

class SwipeEvent(BaseModel):
    """Per-pulse telemetry retained from Intune / Entra sign-ins."""
    time: str  # Display time e.g. 09:30:15 AM (or HH:MM:SS)
    time_24: Optional[str] = None
    ip: Optional[str] = None
    app: Optional[str] = None
    is_office: Optional[bool] = None
    location: Optional[str] = None
    device_os: Optional[str] = None
    is_compliant: Optional[bool] = None
    is_managed: Optional[bool] = None
    device_id: Optional[str] = None
    device_owner_upn: Optional[str] = None
    device_owner_label: Optional[str] = None

class AttendanceRecord(BaseModel):
    employee_id: str
    employee_name: str
    department: str
    date: str  # YYYY-MM-DD
    punch_in: Optional[str] = None  # HH:MM:SS
    punch_out: Optional[str] = None  # HH:MM:SS
    latest_pulse: Optional[str] = None  # Latest live activity pulse
    is_ongoing: bool = False  # True if current day shift is still active
    total_hours: float = 0.0
    working_hours_formatted: str = "0h 0m"
    status: str = "Absent"  # Present, Late, Half-Day, Absent, Weekend
    work_mode: str = "Office"  # Office, WFH, Hybrid
    primary_location: str = "Office"
    primary_ip: Optional[str] = None
    sign_ins_count: int = 0
    anomalies: List[str] = []
    device_trust_status: str = "unverified"  # trusted | flagged_unmanaged | unverified
    punch_device_id: Optional[str] = None
    punch_device_name: Optional[str] = None
    assigned_device_id: Optional[str] = None
    assigned_device_name: Optional[str] = None
    device_os: Optional[str] = None
    intune_compliant: bool = False
    buddy_punch_flag: Optional[Dict[str, Any]] = None  # compliance alert payload (legacy key)
    swipes: List[SwipeEvent] = []
    office_ip_anchored: bool = False
    office_hours: float = 0.0
    remote_hours: float = 0.0
    # Teams Presence (Graph v1.0) — additive from 2026-11-19; does not replace Entra swipes
    teams_first_active: Optional[str] = None
    teams_last_active: Optional[str] = None
    teams_active_hours: float = 0.0
    teams_availability: Optional[str] = None
    teams_activity: Optional[str] = None

class Employee(BaseModel):
    id: str
    name: str
    email: str
    department: str
    role: str
    avatar: Optional[str] = None
    office_location: str = "Headquarters"
    device_serial_number: Optional[str] = None
    assigned_device_id: Optional[str] = None
    assigned_device_name: Optional[str] = None

# New CleanMax Enterprise DPR Schema Models
class User(BaseModel):
    id: str
    name: str
    email: str
    department: str
    role: str
    office_location: str = "Mumbai"
    device_serial_number: Optional[str] = None

class LocationShiftMapping(BaseModel):
    id: str = "default"
    office_location: str
    shift_start_time: str = "09:30:00"
    shift_end_time: str = "18:30:00"
    full_day_hours: float = 8.0
    half_day_hours: float = 4.0
    corporate_office_ips: str = ""
    lunch_deduction_hours: float = 0.75
    timing_buffer_minutes: int = 15

class UserSignInLog(BaseModel):
    id: str
    date: str
    swipes: List[Any] = []  # Rich {time,ip,app} pulses (source of truth for IPs)
    user_id: str
    ip_address: Optional[str] = None  # Computed office-priority anchor from swipes (not stored in DB)

class DailyUserCalendar(BaseModel):
    id: str
    user_id: str
    date: str
    status: str  # Present, Leave, Late, Half Day, Weekend, Holiday
    in_time: Optional[str] = None
    out_time: Optional[str] = None
    latest_pulse: Optional[str] = None
    is_finalized: int = 0
    active_time: float = 0.0
    office_hours: float = 0.0
    remote_hours: float = 0.0
    entra_in_time: Optional[str] = None
    entra_out_time: Optional[str] = None

class SyncState(BaseModel):
    key: str
    delta_link: Optional[str] = None
    last_sync_time: Optional[str] = None
    synced_records: int = 0

class KpiMetrics(BaseModel):
    total_employees: int
    present_today: int
    attendance_rate: float
    on_time_count: int
    late_count: int
    wfo_count: int
    wfh_count: int
    avg_work_hours: float
    interrupted_or_failed_logins: int
    trusted_device_punches: int = 12
    proxy_flagged_punches: int = 3
    device_trust_rate: float = 80.0
    wfo_on_time: Optional[int] = None
    wfo_late: Optional[int] = None

class MatrixCell(BaseModel):
    date: str
    status: str  # P, L, HD, A, WFH, WO
    punch_in: Optional[str] = None
    punch_out: Optional[str] = None
    latest_pulse: Optional[str] = None
    is_ongoing: bool = False
    total_hours: float = 0.0
    work_mode: str = "Office"
    location: str = "Office"
    primary_ip: Optional[str] = None
    sign_in_count: int = 0
    is_late: bool = False
    swipes: List[Any] = []  # SwipeEvent dicts (time, ip, app, is_office, location)
    office_ip_anchored: bool = False
    office_hours: float = 0.0
    remote_hours: float = 0.0
    device_trust_status: Optional[str] = None  # trusted | flagged_unmanaged | unverified
    punch_device_name: Optional[str] = None
    device_os: Optional[str] = None
    buddy_punch_flag: Optional[Dict[str, Any]] = None
    # Teams Presence (additive; Entra swipes remain primary for ≤2026-11-18)
    teams_first_active: Optional[str] = None
    teams_last_active: Optional[str] = None
    teams_active_hours: float = 0.0
    teams_availability: Optional[str] = None
    teams_activity: Optional[str] = None

class EmployeeMatrixRow(BaseModel):
    employee: Employee
    days: Dict[str, MatrixCell]
    present_days: int
    late_days: int
    wfh_days: int
    half_days: int
    total_hours: float
    avg_hours: float

class MatrixResponse(BaseModel):
    start_date: str
    end_date: str
    dates: List[str]
    matrix: List[EmployeeMatrixRow]
    total: int = 0
    page: int = 1
    limit: int = 25
    total_pages: int = 1
    departments: List[str] = []

class DailyAttendanceResponse(BaseModel):
    records: List[AttendanceRecord]
    total: int = 0
    page: int = 1
    limit: int = 50
    total_pages: int = 1
    trusted_count: int = 0
    flagged_count: int = 0

class HourlyDistribution(BaseModel):
    hour: str
    sign_in_count: int
    unique_users: int

class HoursBucket(BaseModel):
    bucket: str
    count: int

class AnalyticsCharts(BaseModel):
    hourly_trend: List[HourlyDistribution]
    hours_distribution: List[HoursBucket]
    daily_attendance_trend: List[Dict[str, Any]]
    work_mode_split: Dict[str, int]

class UserAuthInfo(BaseModel):
    id: str
    email: str
    name: str
    role: str  # "superadmin", "hr", "employee"
    department: str
    designation: str
    employee_id: Optional[str] = None
    avatar: Optional[str] = None

class LoginRequest(BaseModel):
    email: str
    password: str

class LoginResponse(BaseModel):
    token: str
    user: UserAuthInfo

class PersonalAttendanceSummary(BaseModel):
    employee: Employee
    today_record: Optional[AttendanceRecord] = None
    monthly_records: List[AttendanceRecord] = []
    total_days: int = 0
    present_days: int = 0
    late_days: int = 0
    half_days: int = 0
    wfh_days: int = 0
    total_hours: float = 0.0
    avg_hours: float = 0.0
    punctuality_pct: float = 0.0
    recent_logs: List[SignInLog] = []

class ResolveIncidentRequest(BaseModel):
    incidentId: str
    decision: str
    remarks: Optional[str] = ""


