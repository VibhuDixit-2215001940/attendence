import os

import json

from datetime import datetime, date, timedelta, time

from typing import List, Optional, Dict, Any

from sqlalchemy import (
    create_engine, Column, String, Integer, Float, Boolean, Text, or_, text
)

from sqlalchemy.orm import declarative_base, sessionmaker, Session

from app.models import (

    Employee, SignInLog, User, LocationShiftMapping, 

    UserSignInLog, DailyUserCalendar, SyncState

)

from app.config import settings



# Database file location:
# - ATTENDANCE_DB_PATH / DATA_DIR env overrides (Railway volume: DATA_DIR=/data)
# - Vercel / Lambda: ephemeral /tmp copy seeded from bundled DB
# - Local / Docker: backend/data/attendance.db
is_serverless = (
    os.environ.get("VERCEL") == "1"
    or os.environ.get("AWS_LAMBDA_FUNCTION_NAME") is not None
    or os.environ.get("VERCEL_ENV") is not None
)


def _seed_db_if_empty(dest_path: str) -> None:
    import shutil
    if os.path.exists(dest_path) and os.path.getsize(dest_path) > 0:
        return
    current_dir = os.path.dirname(os.path.abspath(__file__))
    candidate_paths = [
        os.path.join(os.path.dirname(current_dir), "data", "attendance.db"),
        os.path.join(current_dir, "data", "attendance.db"),
        os.path.join("/var/task", "backend", "data", "attendance.db"),
        os.path.join("/var/task", "data", "attendance.db"),
        os.path.join("/app", "data", "attendance.db"),
    ]
    for src in candidate_paths:
        if os.path.exists(src) and os.path.getsize(src) > 0:
            try:
                os.makedirs(os.path.dirname(dest_path) or ".", exist_ok=True)
                shutil.copy2(src, dest_path)
                print(
                    f"[DB Init] Copied bundled database from {src} to {dest_path} "
                    f"({os.path.getsize(dest_path)} bytes)"
                )
                return
            except Exception as e:
                print(f"[DB Init Warning]: {e}")


_env_db = (os.environ.get("ATTENDANCE_DB_PATH") or "").strip()
_env_data_dir = (os.environ.get("DATA_DIR") or "").strip()

if _env_db:
    DB_PATH = _env_db
    DATA_DIR = os.path.dirname(DB_PATH) or "."
    os.makedirs(DATA_DIR, exist_ok=True)
    _seed_db_if_empty(DB_PATH)
elif is_serverless:
    DATA_DIR = os.path.join("/tmp", "data")
    os.makedirs(DATA_DIR, exist_ok=True)
    DB_PATH = os.path.join(DATA_DIR, "attendance.db")
    _seed_db_if_empty(DB_PATH)
else:
    BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    DATA_DIR = _env_data_dir or os.path.join(BASE_DIR, "data")
    os.makedirs(DATA_DIR, exist_ok=True)
    DB_PATH = os.path.join(DATA_DIR, "attendance.db")
    if _env_data_dir:
        _seed_db_if_empty(DB_PATH)

print(f"[DB] Using sqlite at {DB_PATH} (serverless={is_serverless})")


DATABASE_URL = f"sqlite:///{DB_PATH}"



engine = create_engine(

    DATABASE_URL, 

    connect_args={"check_same_thread": False}

)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()



# ===========================================================================

# 1. Users Table

# Schema: Users - id, name, email, department, role, office location (Mum, Guru), Device Serial Number

# ===========================================================================

class UserModel(Base):

    __tablename__ = "users"



    id = Column(String(64), primary_key=True)

    name = Column(String(255), nullable=False)

    email = Column(String(255), nullable=False, unique=True)

    department = Column(String(128), default="General")

    role = Column(String(128), default="Staff")

    office_location = Column(String(128), default="Mumbai")  # e.g., Mumbai, Gurugram

    device_serial_number = Column(String(128), nullable=True)
    aad_object_id = Column(String(64), nullable=True, index=True)  # Entra object id for Presence API



# ===========================================================================

# 2. Location-Shift Mapping Table

# Schema: Location-Shift Mapping - Office Location, Shift time (start and end),

#         Full day/Half Day req, Corporate office IP, Lunch Deduction hours,

#         Full Day timing Buffer. (default - 15 min both sides)

# ===========================================================================

class LocationShiftMappingModel(Base):

    __tablename__ = "location_shift_mapping"



    id = Column(String(64), primary_key=True, default="default")

    office_location = Column(String(128), nullable=False, unique=True)

    shift_start_time = Column(String(32), default="09:30:00")

    shift_end_time = Column(String(32), default="18:30:00")

    full_day_hours = Column(Float, default=8.0)

    half_day_hours = Column(Float, default=4.0)

    corporate_office_ips = Column(Text, default="", nullable=True)

    lunch_deduction_hours = Column(Float, default=0.75)

    timing_buffer_minutes = Column(Integer, default=15)



# ===========================================================================

# 3. Sign-in Logs (Rich Swipes Array) Table

# Schema: one row per employee per day. All pulse IPs live inside swipes JSON only.

# swipes: [{"time":"09:15:22","ip":"14.143.27.210","app":"Microsoft Teams"}, ...]

# ===========================================================================

class SignInLogModel(Base):

    __tablename__ = "sign_in_logs"



    id = Column(String(64), primary_key=True)

    date = Column(String(32), nullable=False, index=True)

    swipes = Column(Text, default="[]")  # Rich JSON: [{"time","ip","app"}, ...]

    user_id = Column(String(64), nullable=False, index=True)



# ===========================================================================

# 4. Daily User Calendar Table

# Schema: Daily User Calender - user_id, Date, status - [present, Leave, Late, Half Day, Weekend, Holiday),

#         if present - in-time, out-time, active time.

# ===========================================================================

class DailyUserCalendarModel(Base):

    __tablename__ = "daily_user_calendar"



    id = Column(String(64), primary_key=True)

    user_id = Column(String(64), nullable=False, index=True)

    date = Column(String(32), nullable=False, index=True)
    status = Column(String(32), default="Absent")  # Present, Leave, Late, Half Day, Weekend, Holiday
    in_time = Column(String(32), nullable=True)  # effective (Entra + Teams)
    out_time = Column(String(32), nullable=True)
    latest_pulse = Column(String(32), nullable=True)
    is_finalized = Column(Integer, default=0)
    active_time = Column(Float, default=0.0)  # total hours (effective window)
    office_hours = Column(Float, default=0.0)  # Entra IP office segments
    remote_hours = Column(Float, default=0.0)  # total − office
    entra_in_time = Column(String(32), nullable=True)  # raw first Entra swipe
    entra_out_time = Column(String(32), nullable=True)  # raw last Entra swipe

# ===========================================================================
# 5. Sync State Table (Kept as it is)
# ===========================================================================
class SyncStateModel(Base):
    __tablename__ = "sync_state"

    key = Column(String(64), primary_key=True)
    delta_link = Column(Text, nullable=True)
    last_sync_time = Column(String(64), nullable=True)
    synced_records = Column(Integer, default=0)

# ===========================================================================
# 6. Teams Presence Daily (one row per user per day — same pattern as sign_in_logs)
#    transitions JSON: [{"time":"09:02:00","active":1}, ...] Active↔Inactive flips only
#    Status is a single field: last_is_active (0/1). API maps that → "Active"|"Inactive".
#    Retention: TEAMS_PRESENCE_RETENTION_DAYS (env). Raw Graph statuses never stored.
# ===========================================================================
class TeamsPresenceDailyModel(Base):
    __tablename__ = "teams_presence_daily"

    id = Column(String(64), primary_key=True)  # TPD-{user_id}-{date}
    user_id = Column(String(64), nullable=False, index=True)
    date = Column(String(32), nullable=False, index=True)
    first_active_at = Column(String(32), nullable=True)  # IST display
    last_active_at = Column(String(32), nullable=True)
    active_minutes = Column(Float, default=0.0)
    sample_count = Column(Integer, default=0)  # polls seen today
    last_is_active = Column(Integer, nullable=True)  # 0=Inactive, 1=Active (sole status field)
    last_sampled_at = Column(String(32), nullable=True)  # last poll timestamp IST (accrual cursor)
    transitions = Column(Text, default="[]")  # JSON flip timeline (like sign_in_logs.swipes)


# ===========================================================================
# 6. Intune Device Registry — azureADDeviceId → owner UPN + serial
#    Used to join Entra sign-in deviceDetail.deviceId (GUID) to Intune owner
#    for production buddy-punch detection (signer UPN ≠ device owner UPN).
# ===========================================================================
class DeviceRegistryModel(Base):
    __tablename__ = "device_registry"

    azure_ad_device_id = Column(String(64), primary_key=True)  # Entra/Intune azureADDeviceId GUID
    owner_upn = Column(String(255), nullable=True, index=True)
    serial_number = Column(String(128), nullable=True)
    model = Column(String(255), nullable=True)
    serial_label = Column(String(255), nullable=True)  # "SERIAL (Model)"
    device_name = Column(String(255), nullable=True)
    operating_system = Column(String(64), nullable=True)
    updated_at = Column(String(64), nullable=True)


# Create all tables if not existing
Base.metadata.create_all(bind=engine)

# Lightweight schema migrations (SQLite)
try:
    with engine.connect() as conn:
        res = conn.execute(text("PRAGMA table_info(daily_user_calendar)")).fetchall()
        col_names = [r[1] for r in res]
        if "latest_pulse" not in col_names:
            conn.execute(text("ALTER TABLE daily_user_calendar ADD COLUMN latest_pulse VARCHAR(32)"))
        if "is_finalized" not in col_names:
            conn.execute(text("ALTER TABLE daily_user_calendar ADD COLUMN is_finalized INTEGER DEFAULT 0"))
        if "office_hours" not in col_names:
            conn.execute(text("ALTER TABLE daily_user_calendar ADD COLUMN office_hours FLOAT DEFAULT 0"))
            print("[DB Migration] Added daily_user_calendar.office_hours")
        if "remote_hours" not in col_names:
            conn.execute(text("ALTER TABLE daily_user_calendar ADD COLUMN remote_hours FLOAT DEFAULT 0"))
            print("[DB Migration] Added daily_user_calendar.remote_hours")
        if "entra_in_time" not in col_names:
            conn.execute(text("ALTER TABLE daily_user_calendar ADD COLUMN entra_in_time VARCHAR(32)"))
            print("[DB Migration] Added daily_user_calendar.entra_in_time")
        if "entra_out_time" not in col_names:
            conn.execute(text("ALTER TABLE daily_user_calendar ADD COLUMN entra_out_time VARCHAR(32)"))
            print("[DB Migration] Added daily_user_calendar.entra_out_time")

        user_cols = [r[1] for r in conn.execute(text("PRAGMA table_info(users)")).fetchall()]
        if "aad_object_id" not in user_cols:
            conn.execute(text("ALTER TABLE users ADD COLUMN aad_object_id VARCHAR(64)"))
            print("[DB Migration] Added users.aad_object_id for Teams Presence API.")

        # Teams presence daily: drop redundant last_availability / last_activity
        # (status lives only in last_is_active 0/1; API derives Active/Inactive)
        tpd_cols = [r[1] for r in conn.execute(text("PRAGMA table_info(teams_presence_daily)")).fetchall()]
        if tpd_cols:
            if "last_is_active" not in tpd_cols:
                conn.execute(text("ALTER TABLE teams_presence_daily ADD COLUMN last_is_active INTEGER"))
                print("[DB Migration] Added teams_presence_daily.last_is_active.")
            if "last_sampled_at" not in tpd_cols:
                conn.execute(text("ALTER TABLE teams_presence_daily ADD COLUMN last_sampled_at VARCHAR(32)"))
                print("[DB Migration] Added teams_presence_daily.last_sampled_at.")
            if "transitions" not in tpd_cols:
                conn.execute(text("ALTER TABLE teams_presence_daily ADD COLUMN transitions TEXT DEFAULT '[]'"))
                print("[DB Migration] Added teams_presence_daily.transitions JSON column.")

            redundant = [c for c in ("last_availability", "last_activity") if c in tpd_cols]
            if redundant:
                try:
                    for col in redundant:
                        conn.execute(text(f"ALTER TABLE teams_presence_daily DROP COLUMN {col}"))
                    print(f"[DB Migration] Dropped redundant teams_presence_daily columns: {', '.join(redundant)}")
                except Exception as drop_err:
                    print(f"[DB Migration] DROP COLUMN failed ({drop_err}); rebuilding teams_presence_daily...")
                    conn.execute(text("""
                        CREATE TABLE teams_presence_daily_new (
                            id VARCHAR(64) PRIMARY KEY,
                            user_id VARCHAR(64) NOT NULL,
                            date VARCHAR(32) NOT NULL,
                            first_active_at VARCHAR(32),
                            last_active_at VARCHAR(32),
                            active_minutes FLOAT DEFAULT 0,
                            sample_count INTEGER DEFAULT 0,
                            last_is_active INTEGER,
                            last_sampled_at VARCHAR(32),
                            transitions TEXT DEFAULT '[]'
                        )
                    """))
                    conn.execute(text("""
                        INSERT INTO teams_presence_daily_new (
                            id, user_id, date, first_active_at, last_active_at,
                            active_minutes, sample_count, last_is_active, last_sampled_at, transitions
                        )
                        SELECT
                            id, user_id, date, first_active_at, last_active_at,
                            active_minutes, sample_count,
                            CASE
                                WHEN last_is_active IS NOT NULL THEN last_is_active
                                WHEN lower(coalesce(last_availability, '')) = 'active' THEN 1
                                WHEN last_availability IS NOT NULL THEN 0
                                ELSE NULL
                            END,
                            last_sampled_at,
                            coalesce(transitions, '[]')
                        FROM teams_presence_daily
                    """))
                    conn.execute(text("DROP TABLE teams_presence_daily"))
                    conn.execute(text("ALTER TABLE teams_presence_daily_new RENAME TO teams_presence_daily"))
                    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_teams_presence_daily_user_id ON teams_presence_daily (user_id)"))
                    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_teams_presence_daily_date ON teams_presence_daily (date)"))
                    print("[DB Migration] Rebuilt teams_presence_daily without last_availability/last_activity.")

        # Legacy every-poll / transition-row table retired — timeline lives on daily.transitions
        try:
            conn.execute(text("DROP TABLE IF EXISTS teams_presence_samples"))
        except Exception:
            pass

        # Composite indexes for matrix month-range lookups
        try:
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_sign_in_logs_user_date ON sign_in_logs (user_id, date)"
            ))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_daily_cal_user_date ON daily_user_calendar (user_id, date)"
            ))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_teams_presence_user_date ON teams_presence_daily (user_id, date)"
            ))
        except Exception as idx_err:
            print(f"[DB Migration] Index note: {idx_err}")

        # Drop denormalized sign_in_logs.ip_address — IPs are stored per-pulse in swipes JSON only
        sil_cols = [r[1] for r in conn.execute(text("PRAGMA table_info(sign_in_logs)")).fetchall()]
        if "ip_address" in sil_cols:
            try:
                conn.execute(text("ALTER TABLE sign_in_logs DROP COLUMN ip_address"))
                print("[DB Migration] Dropped obsolete sign_in_logs.ip_address column (IPs live in swipes JSON).")
            except Exception as drop_err:
                # Older SQLite without DROP COLUMN: rebuild table
                print(f"[DB Migration] DROP COLUMN unsupported ({drop_err}); rebuilding sign_in_logs...")
                conn.execute(text("""
                    CREATE TABLE IF NOT EXISTS sign_in_logs_new (
                        id VARCHAR(64) PRIMARY KEY,
                        date VARCHAR(32) NOT NULL,
                        swipes TEXT DEFAULT '[]',
                        user_id VARCHAR(64) NOT NULL
                    )
                """))
                conn.execute(text("""
                    INSERT INTO sign_in_logs_new (id, date, swipes, user_id)
                    SELECT id, date, swipes, user_id FROM sign_in_logs
                """))
                conn.execute(text("DROP TABLE sign_in_logs"))
                conn.execute(text("ALTER TABLE sign_in_logs_new RENAME TO sign_in_logs"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_sign_in_logs_date ON sign_in_logs (date)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_sign_in_logs_user_id ON sign_in_logs (user_id)"))
                print("[DB Migration] Rebuilt sign_in_logs without ip_address.")
        conn.commit()
except Exception as e:
    print(f"[DB Migration Note]: {e}")



def get_db():

    db = SessionLocal()

    try:

        yield db

    finally:

        db.close()



class SqlDataStore:

    """SQL Database Manager operating strictly on the 5 CleanMax DPR tables."""

    

    def __init__(self):

        self._cached_employees: Optional[List[Employee]] = None

        self._cached_logs: Optional[List[SignInLog]] = None

        self._cached_shift_rules: Optional[dict] = None

        self.init_defaults()



    def invalidate_cache(self):

        self._cached_employees = None

        self._cached_logs = None

        self._cached_shift_rules = None

        self._cached_rules_by_loc = None



    def get_session(self) -> Session:

        return SessionLocal()



    def init_defaults(self):
        """Ensure location_shift_mapping table has a default row if completely empty. Zero hardcoded IPs."""
        session = self.get_session()
        try:
            count = session.query(LocationShiftMappingModel).count()
            if count == 0:
                session.add(LocationShiftMappingModel(
                    id="default",
                    office_location="Default",
                    shift_start_time="09:30:00",
                    shift_end_time="18:30:00",
                    full_day_hours=8.0,
                    half_day_hours=4.0,
                    corporate_office_ips="",
                    lunch_deduction_hours=0.75,
                    timing_buffer_minutes=15
                ))
                session.commit()
        except Exception as e:
            session.rollback()
            print(f"[Init Defaults Error]: {e}")
        finally:

            session.close()



    def get_users(self) -> List[User]:

        session = self.get_session()

        try:

            rows = session.query(UserModel).all()

            return [

                User(

                    id=r.id,

                    name=r.name,

                    email=r.email,

                    department=r.department,

                    role=r.role,

                    office_location=r.office_location,

                    device_serial_number=r.device_serial_number

                )

                for r in rows

            ]

        finally:

            session.close()



    def get_employees(self) -> List[Employee]:

        """Provides backward-compatible Employee objects from the users table."""

        if self._cached_employees is not None:

            return self._cached_employees

        session = self.get_session()

        try:

            rows = session.query(UserModel).all()

            self._cached_employees = [

                Employee(

                    id=r.id,

                    name=r.name,

                    email=r.email,

                    department=r.department,

                    role=r.role,

                    office_location=r.office_location,

                    device_serial_number=r.device_serial_number,

                    assigned_device_id=r.device_serial_number,

                    assigned_device_name=f"CleanMax Device ({r.device_serial_number})" if r.device_serial_number else None

                )

                for r in rows

            ]

            return self._cached_employees

        finally:

            session.close()



    def get_location_shifts(self) -> List[LocationShiftMapping]:

        session = self.get_session()

        try:

            rows = session.query(LocationShiftMappingModel).all()

            return [

                LocationShiftMapping(

                    id=r.id,

                    office_location=r.office_location,

                    shift_start_time=r.shift_start_time,

                    shift_end_time=r.shift_end_time,

                    full_day_hours=r.full_day_hours,

                    half_day_hours=r.half_day_hours,

                    corporate_office_ips=r.corporate_office_ips,

                    lunch_deduction_hours=r.lunch_deduction_hours,

                    timing_buffer_minutes=r.timing_buffer_minutes

                )

                for r in rows

            ]

        finally:

            session.close()



    def get_shift_rules(self, location: str = "Default") -> dict:

        """Retrieves shift configuration from location_shift_mapping."""

        if not hasattr(self, "_cached_rules_by_loc") or self._cached_rules_by_loc is None:
            self._cached_rules_by_loc = {}

        if location in self._cached_rules_by_loc:
            return self._cached_rules_by_loc[location]

        session = self.get_session()

        try:

            rule = session.query(LocationShiftMappingModel).filter_by(office_location=location).first()

            if not rule:

                rule = session.query(LocationShiftMappingModel).filter_by(office_location="Default").first()

            if not rule:

                rule = session.query(LocationShiftMappingModel).first()



            if not rule:

                res = {

                    "shift_start": "09:30:00",

                    "late_grace_minutes": 15,

                    "full_day_hours": 8.0,

                    "half_day_hours": 4.0,

                    "auto_lunch_deduction_hours": 0.75,

                    "office_ips": []

                }

                self._cached_rules_by_loc[location] = res
                return res



            ips = [ip.strip() for ip in (rule.corporate_office_ips or "").split(",") if ip.strip()]

            res = {

                "shift_start": rule.shift_start_time,

                "late_grace_minutes": rule.timing_buffer_minutes,

                "full_day_hours": rule.full_day_hours,

                "half_day_hours": rule.half_day_hours,

                "auto_lunch_deduction_hours": rule.lunch_deduction_hours,

                "office_ips": ips

            }

            self._cached_rules_by_loc[location] = res
            return res
        finally:
            session.close()

    def get_all_shift_rules_map(self) -> dict:
        """Retrieves shift configuration for all locations mapped from location_shift_mapping."""
        if hasattr(self, "_cached_all_rules_map") and self._cached_all_rules_map is not None:
            return self._cached_all_rules_map

        session = self.get_session()
        try:
            rows = session.query(LocationShiftMappingModel).all()
            rules_map = {}
            for r in rows:
                ips = [ip.strip() for ip in (r.corporate_office_ips or "").split(",") if ip.strip()]
                rules_map[r.office_location] = {
                    "location": r.office_location,
                    "shift_start": r.shift_start_time,
                    "shift_end": r.shift_end_time,
                    "late_grace_minutes": r.timing_buffer_minutes,
                    "full_day_hours": r.full_day_hours,
                    "half_day_hours": r.half_day_hours,
                    "auto_lunch_deduction_hours": r.lunch_deduction_hours,
                    "corporate_office_ips": r.corporate_office_ips or "",
                    "office_ips": ips
                }
            self._cached_all_rules_map = rules_map
            return rules_map
        finally:
            session.close()



    def update_shift_rules(self, data: dict, location: str = "Mumbai") -> dict:
        """
        Updates a SINGLE office_location row in location_shift_mapping.
        (Previously incorrectly wrote the same payload into Default + Mumbai + target.)
        """
        loc = (location or "Mumbai").strip() or "Mumbai"
        session = self.get_session()
        try:
            rule = session.query(LocationShiftMappingModel).filter_by(office_location=loc).first()
            if not rule and loc == "Default":
                rule = session.query(LocationShiftMappingModel).filter_by(id="default").first()
            if not rule:
                rule = LocationShiftMappingModel(
                    id=f"LOC-{loc.replace(' ', '-')[:48]}",
                    office_location=loc,
                )
                session.add(rule)

            if "shift_start" in data and data["shift_start"] is not None:
                rule.shift_start_time = str(data["shift_start"]).strip()
            if "shift_end" in data and data["shift_end"] is not None:
                rule.shift_end_time = str(data["shift_end"]).strip()
            if "late_grace_minutes" in data and data["late_grace_minutes"] is not None:
                rule.timing_buffer_minutes = int(data["late_grace_minutes"])
            if "full_day_hours" in data and data["full_day_hours"] is not None:
                rule.full_day_hours = float(data["full_day_hours"])
            if "half_day_hours" in data and data["half_day_hours"] is not None:
                rule.half_day_hours = float(data["half_day_hours"])
            if "office_ips" in data and data["office_ips"] is not None:
                if isinstance(data["office_ips"], list):
                    rule.corporate_office_ips = ", ".join(
                        str(ip).strip() for ip in data["office_ips"] if str(ip).strip()
                    )
                else:
                    rule.corporate_office_ips = str(data["office_ips"])

            session.commit()
            self._cached_shift_rules = None
            self._cached_rules_by_loc = {}
            self._cached_all_rules_map = None
            try:
                from app.services.attendance import invalidate_office_ip_cache
                invalidate_office_ip_cache()
            except Exception:
                pass
            return self.get_shift_rules(loc)
        finally:
            session.close()



    def count_logs(self) -> int:
        """Provides fast SQL COUNT() without loading and parsing tens of thousands of JSON records."""
        session = self.get_session()
        try:
            return session.query(SignInLogModel).count()
        finally:
            session.close()

    def _flatten_sign_in_rows(self, rows, user_map) -> List[SignInLog]:
        """Expand rich (or legacy) day rows into per-pulse SignInLog objects with authentic IPs."""
        from app.utils.swipes import parse_swipes
        from app.services.attendance import resolve_ip_location

        flat_logs: List[SignInLog] = []
        for r in rows:
            user = user_map.get(r.user_id)
            upn = user.email if user else f"{r.user_id.lower()}@cleanmax.com"
            name = user.name if user else r.user_id
            swipes_list = parse_swipes(r.swipes)

            for idx, swipe in enumerate(swipes_list):
                lid = f"{r.id}-{idx}"
                swipe_ip = (swipe.get("ip") or "").strip()
                app_name = swipe.get("app") or ("Windows Sign In" if idx == 0 else "Microsoft Teams")
                is_off, loc_name = resolve_ip_location(swipe_ip)
                loc_display = loc_name if is_off else "Remote"
                flat_logs.append(SignInLog(
                    id=lid,
                    created_date_time=f"{r.date}, {swipe['time']}",
                    user_principal_name=upn,
                    user_display_name=name,
                    app_display_name=app_name,
                    status="Success",
                    error_code=0,
                    failure_reason=None,
                    ip_address=swipe_ip,
                    city=loc_display,
                    # Mapped office name is enough; avoid hardcoding a country over Dubai/Thailand/etc.
                    country=None,
                    is_interactive=True,
                    device_os=(swipe.get("device_os") or None),
                    is_compliant=swipe.get("is_compliant") if "is_compliant" in swipe else None,
                    is_managed=swipe.get("is_managed") if "is_managed" in swipe else None,
                    device_id=(swipe.get("device_id") or None),
                    device_owner_upn=(swipe.get("device_owner_upn") or None),
                    device_owner_label=(swipe.get("device_owner_label") or None),
                ))
        return flat_logs

    def get_logs(self, limit: Optional[int] = None) -> List[SignInLog]:

        """Provides flat SignInLog list from sign_in_logs swipes table for raw viewers."""

        session = self.get_session()

        try:

            query = session.query(SignInLogModel)

            if limit:

                query = query.limit(limit)

            rows = query.all()
            user_map = {u.id: u for u in session.query(UserModel).all()}
            return self._flatten_sign_in_rows(rows, user_map)

        finally:

            session.close()




    def get_available_months(self) -> List[Dict[str, Any]]:
        """Returns distinct months/years and available dates present in sign_in_logs."""
        session = self.get_session()
        try:
            date_rows = session.query(SignInLogModel.date).distinct().order_by(SignInLogModel.date.asc()).all()
            dates = [r[0] for r in date_rows if r[0]]
            by_month: Dict[str, List[str]] = {}
            for d in dates:
                ym = d[:7]
                by_month.setdefault(ym, []).append(d)

            result: List[Dict[str, Any]] = []
            for ym in sorted(by_month.keys()):
                d_list = sorted(by_month[ym])
                try:
                    label = datetime.strptime(ym, "%Y-%m").strftime("%B %Y")
                except Exception:
                    label = ym
                result.append({
                    "month": ym,
                    "label": label,
                    "min_date": d_list[0],
                    "max_date": d_list[-1],
                    "available_dates": d_list,
                })
            return result
        finally:
            session.close()

    def get_employees_paginated(
        self,
        page: int = 1,
        limit: int = 25,
        search: Optional[str] = None,
        department: Optional[str] = None,
        status: Optional[str] = None,
        target_date: Optional[str] = None,
    ):
        """Fetches paginated Employee objects directly via SQL LIMIT/OFFSET and filters."""
        session = self.get_session()
        try:
            dept_rows = session.query(UserModel.department).distinct().all()
            unique_depts = sorted([d[0] for d in dept_rows if d[0]])
            all_departments = ["All"] + unique_depts

            query = session.query(UserModel)
            if isinstance(department, str) and department != "All":
                query = query.filter(UserModel.department == department)
            if isinstance(search, str) and search.strip():
                pattern = f"%{search.strip()}%"
                query = query.filter(
                    or_(
                        UserModel.name.ilike(pattern),
                        UserModel.email.ilike(pattern),
                        UserModel.role.ilike(pattern),
                        UserModel.department.ilike(pattern),
                        UserModel.office_location.ilike(pattern),
                        UserModel.id.ilike(pattern),
                    )
                )

            # Attendance Status filtering — calendar-first (avoid parsing all swipe JSON)
            if status and status != "All" and target_date:
                s_raw = status.strip()
                s_lower = s_raw.lower()
                code_map = {
                    "p": "office",
                    "l": "late",
                    "hd": "half day",
                    "wfh": "wfh",
                    "a": "absent",
                    "wo": "weekend",
                }
                s_lower = code_map.get(s_lower, s_lower)

                cal_rows = (
                    session.query(
                        DailyUserCalendarModel.user_id,
                        DailyUserCalendarModel.status,
                        DailyUserCalendarModel.in_time,
                    )
                    .filter(DailyUserCalendarModel.date == target_date)
                    .all()
                )
                office_uids = set()
                wfh_uids = set()
                half_uids = set()
                weekend_uids = set()
                late_uids = set()
                worked_uids = set()
                default_rules = self.get_shift_rules("Default") or self.get_shift_rules("Mumbai") or {}
                try:
                    target_dt = datetime.strptime(target_date, "%Y-%m-%d").date()
                except Exception:
                    target_dt = datetime.utcnow().date()
                shift_raw = default_rules.get("shift_start") or "09:30:00"
                try:
                    shift_t = datetime.strptime(shift_raw, "%H:%M:%S").time()
                except Exception:
                    try:
                        shift_t = datetime.strptime(shift_raw, "%H:%M").time()
                    except Exception:
                        shift_t = time(9, 30)
                grace = int(
                    default_rules.get("late_grace_minutes")
                    if default_rules.get("late_grace_minutes") is not None
                    else 15
                )
                cutoff = (datetime.combine(target_dt, shift_t) + timedelta(minutes=grace)).time()

                for uid, st, in_time in cal_rows:
                    st_l = (st or "").strip().lower()
                    if "weekend" in st_l or "holiday" in st_l:
                        weekend_uids.add(uid)
                        continue
                    if "half" in st_l:
                        half_uids.add(uid)
                        worked_uids.add(uid)
                        continue
                    if "wfh" in st_l:
                        wfh_uids.add(uid)
                        worked_uids.add(uid)
                    elif "present" in st_l or "late" in st_l or in_time:
                        office_uids.add(uid)
                        worked_uids.add(uid)
                    if "late" in st_l:
                        late_uids.add(uid)
                    elif in_time:
                        try:
                            punch_t = datetime.strptime(in_time.strip(), "%I:%M %p").time()
                            if punch_t > cutoff:
                                late_uids.add(uid)
                        except Exception:
                            pass

                if s_lower in ["office", "present (office)", "office (present)"]:
                    office_present = office_uids - half_uids
                    query = query.filter(UserModel.id.in_(office_present if office_present else {"__none__"}))
                elif s_lower in ["wfh", "remote", "wfh (remote)"]:
                    wfh_only = wfh_uids - office_uids - half_uids
                    query = query.filter(UserModel.id.in_(wfh_only if wfh_only else {"__none__"}))
                elif s_lower in ["present", "present (working)", "working", "all working", "all working (office + wfh)"]:
                    query = query.filter(UserModel.id.in_(worked_uids if worked_uids else {"__none__"}))
                elif s_lower in ["half day", "half-day"]:
                    query = query.filter(UserModel.id.in_(half_uids if half_uids else {"__none__"}))
                elif s_lower in ["absent"]:
                    query = query.filter(~UserModel.id.in_(worked_uids))
                    if weekend_uids:
                        query = query.filter(~UserModel.id.in_(weekend_uids))
                elif s_lower in ["weekend"]:
                    query = query.filter(UserModel.id.in_(weekend_uids if weekend_uids else {"__none__"}))
                elif s_lower in ["late"]:
                    query = query.filter(UserModel.id.in_(late_uids if late_uids else {"__none__"}))

            total_records = query.count()
            query = query.order_by(UserModel.name.asc())
            if limit > 0:
                offset = max(0, (page - 1) * limit)
                rows = query.offset(offset).limit(limit).all()
            else:
                rows = query.all()

            employees = [
                Employee(
                    id=r.id,
                    name=r.name,
                    email=r.email,
                    department=r.department,
                    role=r.role,
                    office_location=r.office_location,
                    device_serial_number=r.device_serial_number,
                    assigned_device_id=r.device_serial_number,
                    assigned_device_name=f"CleanMax Device ({r.device_serial_number})" if r.device_serial_number else None,
                )
                for r in rows
            ]
            return employees, total_records, all_departments
        finally:
            session.close()

    def get_logs_filtered(
        self,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        user_ids: Optional[List[str]] = None,
    ) -> List[SignInLog]:
        """Fetches SignInLog objects filtered in SQL by date range and user_ids."""
        if user_ids is not None and len(user_ids) == 0:
            return []
        session = self.get_session()
        try:
            query = session.query(SignInLogModel)
            if start_date:
                query = query.filter(SignInLogModel.date >= start_date)
            if end_date:
                query = query.filter(SignInLogModel.date <= end_date)
            if user_ids is not None:
                query = query.filter(SignInLogModel.user_id.in_(user_ids))
            rows = query.all()

            user_query = session.query(UserModel)
            if user_ids is not None:
                user_query = user_query.filter(UserModel.id.in_(user_ids))
            user_map = {u.id: u for u in user_query.all()}
            return self._flatten_sign_in_rows(rows, user_map)
        finally:
            session.close()

    def get_user_swipes(self, date_str: str, user_id: Optional[str] = None) -> List[UserSignInLog]:

        session = self.get_session()

        try:
            from app.utils.swipes import parse_swipes, pick_primary_anchor_ip

            query = session.query(SignInLogModel).filter_by(date=date_str)

            if user_id:

                query = query.filter_by(user_id=user_id)

            rows = query.all()

            result = []
            for r in rows:
                rich = parse_swipes(r.swipes)
                primary = pick_primary_anchor_ip(rich)
                result.append(UserSignInLog(
                    id=r.id,
                    date=r.date,
                    swipes=rich,
                    user_id=r.user_id,
                    ip_address=primary,  # computed office-priority anchor from swipes (not a DB column)
                ))
            return result

        finally:

            session.close()



    def get_daily_calendar(self, date_str: str, user_id: Optional[str] = None) -> List[DailyUserCalendar]:

        session = self.get_session()

        try:

            query = session.query(DailyUserCalendarModel).filter_by(date=date_str)

            if user_id:

                query = query.filter_by(user_id=user_id)

            rows = query.all()

            return [

                DailyUserCalendar(
                    id=r.id,
                    user_id=r.user_id,
                    date=r.date,
                    status=r.status,
                    in_time=r.in_time,
                    out_time=r.out_time,
                    latest_pulse=getattr(r, "latest_pulse", None),
                    office_hours=float(getattr(r, "office_hours", 0.0) or 0.0),
                    remote_hours=float(getattr(r, "remote_hours", 0.0) or 0.0),
                    entra_in_time=getattr(r, "entra_in_time", None),
                    entra_out_time=getattr(r, "entra_out_time", None),
                    is_finalized=getattr(r, "is_finalized", 0),
                    active_time=r.active_time
                )

                for r in rows

            ]

        finally:

            session.close()



    def ensure_date_logs(self, target_date_str: str) -> None:
        """No-op: In live production mode, records are derived strictly from Microsoft Graph / Intune telemetry."""
        return



    def _presence_dict_for_user_day(self, session, user_id: str, day_str: str) -> Optional[dict]:
        row = session.query(TeamsPresenceDailyModel).filter_by(user_id=user_id, date=day_str).first()
        if not row:
            return None
        return {
            "first_active_at": row.first_active_at,
            "last_active_at": row.last_active_at,
            "last_sampled_at": row.last_sampled_at,
            "last_is_active": row.last_is_active,
            "active_minutes": row.active_minutes,
        }

    def _write_calendar_from_fusion(
        self,
        session,
        uid: str,
        d_str: str,
        rich_swipes: list,
        *,
        is_weekend: bool = False,
        force_finalize: bool = False,
    ) -> None:
        """
        Write daily_user_calendar for a user/day.

        Live (today, not finalized): Entra first sign-in only — no Teams fusion,
        no office/remote split (those settle with out_time on finalize cron).
        Finalize / past days: Entra+Teams fusion + office/remote hours.
        """
        from app.config import settings as _settings
        from app.services.day_fusion import fuse_day_telemetry
        from app.utils.helpers import ist_today
        from app.utils.swipes import resolve_swipes_location, swipe_times

        today_str = ist_today()
        is_today = d_str == today_str
        live_day = is_today and not force_finalize
        all_rules = self.get_all_shift_rules_map()
        is_off, loc_name, _ = resolve_swipes_location(rich_swipes)
        loc_rule = all_rules.get(loc_name) or all_rules.get("Default") or all_rules.get("Mumbai") or {}
        rule_full = float(loc_rule.get("full_day_hours", 8.0))
        rule_half = float(loc_rule.get("half_day_hours", 4.0))
        times = swipe_times(rich_swipes)

        def _ensure_cal():
            row = session.query(DailyUserCalendarModel).filter_by(user_id=uid, date=d_str).first()
            if not row:
                row = DailyUserCalendarModel(id=f"CAL-{uid}-{d_str}", user_id=uid, date=d_str)
                session.add(row)
            return row

        def _fmt_hms(t: str) -> Optional[str]:
            if not t:
                return None
            s = str(t).strip()
            for fmt, n in (("%H:%M:%S", 8), ("%H:%M", 5)):
                try:
                    return datetime.strptime(s[:n], fmt).strftime("%I:%M %p")
                except ValueError:
                    continue
            return None

        # Fetch Teams presence telemetry (enabled by default)
        presence = None
        if getattr(_settings, "ENABLE_PRESENCE_HOUR_FUSION", True):
            presence = self._presence_dict_for_user_day(session, uid, d_str)

        # --- Live day: fuse Entra first sign-in and Teams presence first active for in_time ---
        # Punch-out remains unfinalized (None), office/remote hours stay 0 until midnight finalize cron
        if live_day:
            fused = fuse_day_telemetry(
                d_str,
                rich_swipes,
                presence,
                loc_rule,
                is_ongoing=True,
            )
            cal = _ensure_cal()
            if not times and not fused.in_time:
                cal.status = "Weekend" if is_weekend else "Absent"
                cal.in_time = None
                cal.out_time = None
                cal.latest_pulse = None
                cal.active_time = 0.0
                cal.office_hours = 0.0
                cal.remote_hours = 0.0
                cal.entra_in_time = None
                cal.entra_out_time = None
                cal.is_finalized = 0
                return

            cal.status = "Present" if fused.is_office else "WFH"
            cal.in_time = fused.in_time
            cal.out_time = None
            cal.latest_pulse = fused.latest_pulse
            cal.active_time = fused.active_time
            cal.office_hours = 0.0
            cal.remote_hours = 0.0
            cal.entra_in_time = fused.entra_in_time
            cal.entra_out_time = fused.entra_out_time
            cal.is_finalized = 0
            return

        # --- Settled day: fuse Entra + Teams; write office/remote with out_time ---
        fused = fuse_day_telemetry(
            d_str,
            rich_swipes,
            presence,
            loc_rule,
            is_ongoing=False,
        )
        is_off = fused.is_office
        active_hrs_val = fused.active_time

        if not times and not fused.in_time:
            cal = _ensure_cal()
            cal.status = "Weekend" if is_weekend else "Absent"
            cal.in_time = None
            cal.out_time = None
            cal.latest_pulse = None
            cal.active_time = 0.0
            cal.office_hours = 0.0
            cal.remote_hours = 0.0
            cal.entra_in_time = None
            cal.entra_out_time = None
            cal.is_finalized = 1
            return

        if is_weekend:
            st = "Present" if (is_off and active_hrs_val >= rule_half) else "Weekend"
        elif not is_off:
            st = "WFH"
        elif active_hrs_val >= rule_full:
            st = "Present"
        elif active_hrs_val >= rule_half:
            st = "Half Day"
        else:
            st = "Absent"

        cal = _ensure_cal()
        cal.status = st
        cal.in_time = fused.in_time
        cal.out_time = fused.out_time or fused.latest_pulse
        cal.latest_pulse = fused.latest_pulse
        cal.is_finalized = 1
        cal.active_time = active_hrs_val
        cal.office_hours = float(fused.office_hours or 0.0)
        cal.remote_hours = float(fused.remote_hours or 0.0)
        cal.entra_in_time = fused.entra_in_time
        cal.entra_out_time = fused.entra_out_time

    def save_live_sign_in_logs(self, log_dicts: List[dict], replace_demo: bool = False) -> int:
        """
        Saves live Graph /auditLogs/signIns into rich per-pulse swipes and daily_user_calendar.

        Each swipe retains {time, ip, app}. Live day stores Entra first sign-in only;
        office/remote + Teams fusion apply on finalize.
        """
        from app.services.attendance import parse_datetime
        from app.utils.swipes import (
            normalize_swipe, merge_swipe_lists, parse_swipes, serialize_swipes,
        )

        session = self.get_session()
        count = 0
        try:
            users_map = {u.email.lower().strip(): u.id for u in session.query(UserModel).all()}
            # Snapshot ownership at ingest so later Intune reassignments don't rewrite history
            device_registry = self.get_device_registry_map() or {}
            logs_by_user_date: Dict[tuple, List[dict]] = {}

            for l in log_dicts:
                upn = (l.get("user_principal_name") or "").strip().lower()
                uid = users_map.get(upn)
                if not uid:
                    continue

                raw_dt = l.get("created_date_time") or ""
                dt = parse_datetime(raw_dt)
                if not dt:
                    continue
                date_str = dt.strftime("%Y-%m-%d")
                time_str = dt.strftime("%H:%M:%S")
                swipe_payload = {
                    "time": time_str,
                    "ip": l.get("ip_address") or "",
                    "app": l.get("app_display_name") or "Microsoft 365",
                }
                if l.get("device_os"):
                    swipe_payload["device_os"] = l.get("device_os")
                if "is_compliant" in l and l.get("is_compliant") is not None:
                    swipe_payload["is_compliant"] = l.get("is_compliant")
                if "is_managed" in l and l.get("is_managed") is not None:
                    swipe_payload["is_managed"] = l.get("is_managed")
                if l.get("device_id"):
                    did = str(l.get("device_id")).strip()
                    swipe_payload["device_id"] = did
                    meta = device_registry.get(did.lower()) if did else None
                    if meta:
                        if meta.get("owner_upn"):
                            swipe_payload["device_owner_upn"] = meta["owner_upn"]
                        if meta.get("serial_label"):
                            swipe_payload["device_owner_label"] = meta["serial_label"]
                swipe = normalize_swipe(swipe_payload)
                if not swipe:
                    continue
                key = (uid, date_str)
                logs_by_user_date.setdefault(key, []).append(swipe)

            for (uid, d_str), incoming in logs_by_user_date.items():
                existing_swipe = session.query(SignInLogModel).filter_by(user_id=uid, date=d_str).first()
                if existing_swipe:
                    old_rich = parse_swipes(existing_swipe.swipes)
                    merged = merge_swipe_lists(old_rich, incoming)
                    existing_swipe.swipes = serialize_swipes(merged)
                    rich_swipes = merged
                else:
                    rich_swipes = merge_swipe_lists([], incoming)
                    session.add(SignInLogModel(
                        id=f"SWP-{uid}-{d_str}",
                        date=d_str,
                        swipes=serialize_swipes(rich_swipes),
                        user_id=uid,
                    ))

                try:
                    self._write_calendar_from_fusion(session, uid, d_str, rich_swipes)
                except Exception as e:
                    print(f"[save_live_sign_in_logs calendar update]: {e}")
                count += 1

            session.commit()
            self.invalidate_cache()
            return count
        except Exception as e:
            session.rollback()
            raise e
        finally:
            session.close()

    def finalize_daily_attendance(self, target_date_str: Optional[str] = None) -> int:
        """
        End-of-day settlement: Finalizes all unfinalized records for the concluded day at midnight.
        Takes the absolute last swipe of the day as the official punch_out, calculates
        final active hours (with lunch deduction), assigns final status, and marks is_finalized=1.
        """
        session = self.get_session()
        from app.utils.helpers import ist_today, ist_yesterday
        today_str = ist_today()
        if not target_date_str:
            target_date_str = ist_yesterday()

        # Guard: Never finalize current ongoing IST date before midnight!
        if target_date_str >= today_str:
            return 0

        settled_count = 0
        try:
            target_dt = datetime.strptime(target_date_str, "%Y-%m-%d").date()
            is_weekend = target_dt.weekday() >= 5

            from app.utils.swipes import (
                parse_swipes, resolve_swipes_location, swipe_times, serialize_swipes,
            )
            all_rules = self.get_all_shift_rules_map()

            swipes_records = session.query(SignInLogModel).filter_by(date=target_date_str).all()
            swipes_map = {}
            for s in swipes_records:
                rich = parse_swipes(s.swipes)
                if rich and (s.swipes or "").strip().startswith("["):
                    # Upgrade legacy string arrays in-place when settling
                    try:
                        raw = json.loads(s.swipes or "[]")
                        if raw and isinstance(raw[0], str):
                            s.swipes = serialize_swipes(rich)
                    except Exception:
                        pass
                swipes_map[s.user_id] = rich

            users = session.query(UserModel).all()
            for u in users:
                uid = u.id
                rich_swipes = swipes_map.get(uid) or []
                try:
                    self._write_calendar_from_fusion(
                        session,
                        uid,
                        target_date_str,
                        rich_swipes,
                        is_weekend=is_weekend,
                        force_finalize=True,
                    )
                except Exception as e:
                    print(f"[Finalize] fusion failed for {uid}: {e}")
                    continue
                settled_count += 1

            session.commit()
            self.invalidate_cache()
            return settled_count
        except Exception as e:
            session.rollback()
            print(f"[Finalize Daily Attendance Error]: {e}")
            return 0
        finally:
            session.close()



    def sync_live_employees(self, employee_dicts: List[dict], devices: Optional[Dict[str, str]] = None, replace_demo: bool = False) -> int:

        """Synchronizes live CleanMax employee directory into users table with real Intune devices & exact locations."""

        session = self.get_session()

        count = 0

        try:

            for idx, item in enumerate(employee_dicts, start=1):

                email = item["email"].lower().strip()

                name = item["name"]

                dept = item.get("department") or "Operations"

                role = item.get("job_title") or "Staff"

                raw_loc = (item.get("office_location") or item.get("city") or "").strip()

                loc = raw_loc if raw_loc else "Mumbai"

                dev_serial = (devices.get(email) if devices else None) or item.get("device_serial_number")



                existing = session.query(UserModel).filter(UserModel.email.ilike(email)).first()

                aad_oid = (item.get("aad_object_id") or item.get("id") or "").strip() or None
                # Graph user GUID only — ignore our CM-* ids if mistakenly passed as id
                if aad_oid and aad_oid.upper().startswith("CM-"):
                    aad_oid = (item.get("aad_object_id") or "").strip() or None

                if existing:

                    existing.name = name

                    existing.department = dept

                    existing.role = role

                    if loc:

                        existing.office_location = loc

                    if dev_serial:

                        existing.device_serial_number = dev_serial

                    if aad_oid:
                        existing.aad_object_id = aad_oid

                else:

                    emp_id = f"CM-{idx:03d}"

                    while session.query(UserModel).filter_by(id=emp_id).first():

                        idx += 1

                        emp_id = f"CM-{idx:03d}"



                    session.add(UserModel(

                        id=emp_id,

                        name=name,

                        email=email,

                        department=dept,

                        role=role,

                        office_location=loc,

                        device_serial_number=dev_serial,

                        aad_object_id=aad_oid,

                    ))

                count += 1

            session.commit()

            self.invalidate_cache()

            return count

        except Exception as e:

            session.rollback()

            raise e

        finally:

            session.close()

    def sync_device_registry(self, devices_by_aad_id: Dict[str, dict], prune_missing: bool = True) -> int:
        """
        Upsert Intune azureADDeviceId → owner/serial rows for buddy-punch joins.
        When prune_missing=True, remove registry rows no longer returned by Intune
        (retired / wiped devices) so ownership stays accurate after hardware changes.
        """
        if not devices_by_aad_id:
            return 0
        session = self.get_session()
        count = 0
        now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        seen_ids = set()
        try:
            for raw_id, meta in devices_by_aad_id.items():
                aad_id = (raw_id or "").strip().lower()
                if not aad_id:
                    continue
                if not isinstance(meta, dict):
                    continue
                seen_ids.add(aad_id)
                owner = (meta.get("owner_upn") or "").strip().lower() or None
                serial = (meta.get("serial_number") or "").strip() or None
                model = (meta.get("model") or "").strip() or None
                label = (meta.get("serial_label") or "").strip() or None
                if not label and serial:
                    label = f"{serial} ({model})" if model else serial
                existing = session.query(DeviceRegistryModel).filter_by(azure_ad_device_id=aad_id).first()
                if existing:
                    existing.owner_upn = owner
                    existing.serial_number = serial
                    existing.model = model
                    existing.serial_label = label
                    existing.device_name = (meta.get("device_name") or "").strip() or None
                    existing.operating_system = (meta.get("operating_system") or "").strip() or None
                    existing.updated_at = now
                else:
                    session.add(DeviceRegistryModel(
                        azure_ad_device_id=aad_id,
                        owner_upn=owner,
                        serial_number=serial,
                        model=model,
                        serial_label=label,
                        device_name=(meta.get("device_name") or "").strip() or None,
                        operating_system=(meta.get("operating_system") or "").strip() or None,
                        updated_at=now,
                    ))
                count += 1

            if prune_missing and seen_ids:
                stale = (
                    session.query(DeviceRegistryModel)
                    .filter(~DeviceRegistryModel.azure_ad_device_id.in_(list(seen_ids)))
                    .all()
                )
                for row in stale:
                    session.delete(row)

            session.commit()
            return count
        except Exception as e:
            session.rollback()
            print(f"[DB] sync_device_registry failed: {e}")
            return 0
        finally:
            session.close()

    def get_device_registry_map(self) -> Dict[str, dict]:
        """Return {azure_ad_device_id_lower: {owner_upn, serial_label, ...}} for trust evaluation."""
        session = self.get_session()
        try:
            rows = session.query(DeviceRegistryModel).all()
            out: Dict[str, dict] = {}
            for r in rows:
                key = (r.azure_ad_device_id or "").strip().lower()
                if not key:
                    continue
                out[key] = {
                    "azure_ad_device_id": key,
                    "owner_upn": (r.owner_upn or "").strip().lower() or None,
                    "serial_number": r.serial_number,
                    "model": r.model,
                    "serial_label": r.serial_label or (
                        f"{r.serial_number} ({r.model})" if r.serial_number and r.model else r.serial_number
                    ),
                    "device_name": r.device_name,
                    "operating_system": r.operating_system,
                }
            return out
        except Exception as e:
            print(f"[DB] get_device_registry_map failed: {e}")
            return {}
        finally:
            session.close()

    def get_sync_state(self, key: str = "users_delta") -> Optional[dict]:

        session = self.get_session()

        try:

            row = session.query(SyncStateModel).filter_by(key=key).first()

            if not row:

                return None

            return {

                "key": row.key,

                "delta_link": row.delta_link,

                "last_sync_time": row.last_sync_time,

                "synced_records": row.synced_records

            }

        finally:

            session.close()



    def save_sync_state(self, key: str = "users_delta", delta_link: Optional[str] = None, count: int = 0) -> None:

        session = self.get_session()

        try:

            row = session.query(SyncStateModel).filter_by(key=key).first()

            if not row:

                row = SyncStateModel(key=key)

                session.add(row)

            if delta_link is not None:

                row.delta_link = delta_link

            row.last_sync_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

            row.synced_records = count

            session.commit()

        except Exception as e:

            session.rollback()

            raise e

        finally:

            session.close()



    def apply_delta_user_changes(self, changes: List[dict]) -> dict:

        """Applies incremental delta employee updates into users table."""

        session = self.get_session()

        metrics = {"added": 0, "updated": 0, "removed": 0}

        try:

            existing_rows = session.query(UserModel).all()

            emp_map = {e.email.lower().strip(): e for e in existing_rows}

            seen_in_batch = set()

            # Track max numeric CM- ID to generate unique IDs reliably without collisions
            max_num_id = 0
            for e in existing_rows:
                if e.id and e.id.startswith("CM-"):
                    raw_num = e.id.replace("CM-", "")
                    if raw_num.isdigit():
                        max_num_id = max(max_num_id, int(raw_num))



            for u in changes:

                email = (u.get("userPrincipalName") or u.get("mail") or "").strip().lower()

                is_removed = "@removed" in u or not u.get("accountEnabled", True)



                if not email or email in seen_in_batch:

                    continue

                seen_in_batch.add(email)



                if is_removed:

                    if email in emp_map:

                        session.delete(emp_map[email])

                        del emp_map[email]

                        metrics["removed"] += 1

                    continue



                if "#ext#" in email:

                    continue

                if "@cleanmax.com" not in email and "@cleanmaxsolar.com" not in email:

                    continue



                disp_name = (u.get("displayName") or "").strip()

                if not disp_name or disp_name.startswith("System"):

                    continue



                dept = u.get("department") or "Operations"

                role = u.get("jobTitle") or "Staff"

                raw_loc = u.get("city") or u.get("officeLocation") or "Mumbai"

                loc = "Mumbai" if "mumbai" in raw_loc.lower() else ("Gurugram" if any(k in raw_loc.lower() for k in ["guru", "delhi", "ncr"]) else "Mumbai")



                aad_oid = (u.get("id") or "").strip() or None

                if email in emp_map:

                    rec = emp_map[email]

                    rec.name = disp_name

                    rec.department = dept

                    rec.role = role

                    rec.office_location = loc

                    if aad_oid:
                        rec.aad_object_id = aad_oid

                    metrics["updated"] += 1

                else:

                    max_num_id += 1
                    new_id = f"CM-{max_num_id:03d}"

                    new_user = UserModel(

                        id=new_id,

                        name=disp_name,

                        email=email,

                        department=dept,

                        role=role,

                        office_location=loc,

                        device_serial_number=None

                    )

                    session.add(new_user)

                    emp_map[email] = new_user

                    metrics["added"] += 1



            session.commit()

            self.invalidate_cache()

            return metrics

        except Exception as e:

            session.rollback()

            raise e

        finally:

            session.close()



    def migrate_legacy_swipes_to_rich(self) -> dict:
        """
        Upgrade legacy time-only swipe arrays to rich {time,ip,app} objects.
        Legacy rows without per-pulse IPs get empty ip until Graph re-sync.
        """
        from app.utils.swipes import parse_swipes, serialize_swipes
        session = self.get_session()
        upgraded = 0
        already_rich = 0
        try:
            rows = session.query(SignInLogModel).all()
            for r in rows:
                try:
                    raw = json.loads(r.swipes or "[]")
                except Exception:
                    raw = []
                is_legacy = bool(raw) and isinstance(raw[0], str)
                rich = parse_swipes(r.swipes)
                if is_legacy:
                    r.swipes = serialize_swipes(rich)
                    upgraded += 1
                else:
                    already_rich += 1
            session.commit()
            self.invalidate_cache()

            resettled = 0
            if upgraded > 0:
                dates = sorted({r.date for r in rows if r.date})
                from app.utils.helpers import ist_today
                today_str = ist_today()
                for d in dates:
                    if d < today_str:
                        resettled += int(bool(self.finalize_daily_attendance(d)))

            return {
                "total_rows": len(rows),
                "upgraded_from_legacy": upgraded,
                "already_rich": already_rich,
                "dates_resettled": resettled,
                "note": "Run scripts/backfill_rich_swipes.py to restore authentic per-pulse Intune IPs for any legacy rows.",
            }
        except Exception as e:
            session.rollback()
            raise e
        finally:
            session.close()

    def save_imported_data(self, employees: List, logs: List) -> int:
        """Persist CSV-imported employees + sign-in logs via rich swipe ingest path."""
        if employees:
            emp_dicts = []
            for e in employees:
                if isinstance(e, dict):
                    emp_dicts.append({
                        "name": e.get("name"),
                        "email": e.get("email"),
                        "department": e.get("department") or "General",
                        "job_title": e.get("role") or "Staff",
                        "office_location": e.get("office_location") or "Mumbai",
                    })
                else:
                    emp_dicts.append({
                        "name": e.name,
                        "email": e.email,
                        "department": e.department or "General",
                        "job_title": e.role or "Staff",
                        "office_location": e.office_location or "Mumbai",
                    })
            self.sync_live_employees(emp_dicts, replace_demo=False)

        log_dicts = []
        for l in logs:
            if isinstance(l, dict):
                log_dicts.append(l)
            elif hasattr(l, "model_dump"):
                log_dicts.append(l.model_dump())
            elif hasattr(l, "dict"):
                log_dicts.append(l.dict())
            else:
                log_dicts.append({
                    "user_principal_name": l.user_principal_name,
                    "created_date_time": l.created_date_time,
                    "ip_address": l.ip_address,
                    "app_display_name": getattr(l, "app_display_name", "Microsoft 365"),
                })
        return self.save_live_sign_in_logs(log_dicts, replace_demo=False)

    def reset_to_demo_sql(self, session: Optional[Session] = None):
        """Flush attendance tables and reload the built-in demo dataset."""
        from app.services.demo_seed import flush_and_seed

        return flush_and_seed(self)




    def get_users_with_aad_ids(self):
        """Return list of {user_id, aad_object_id, email} for presence polling."""
        session = self.get_session()
        try:
            rows = (
                session.query(UserModel)
                .filter(UserModel.aad_object_id.isnot(None), UserModel.aad_object_id != "")
                .all()
            )
            return [
                {"user_id": r.id, "aad_object_id": r.aad_object_id, "email": r.email}
                for r in rows
            ]
        finally:
            session.close()

    def count_users_missing_aad_id(self) -> int:
        session = self.get_session()
        try:
            return (
                session.query(UserModel)
                .filter((UserModel.aad_object_id.is_(None)) | (UserModel.aad_object_id == ""))
                .count()
            )
        finally:
            session.close()

    def save_teams_presence_snapshot(self, presence_rows: list) -> dict:
        """
        Production ingest for Teams presence polls (sign-in-swipes pattern).

        - One row per user per day on teams_presence_daily
        - Graph statuses collapsed to Active/Inactive; never stored raw
        - transitions JSON appends only on first poll or Active↔Inactive flip
        - Purges whole daily rows older than TEAMS_PRESENCE_RETENTION_DAYS

        presence_rows: [{user_id, is_active, sampled_at, date}]
        """
        from app.config import settings
        from app.services.presence import (
            format_ist_display,
            minutes_between,
            parse_sample_ts,
        )
        from app.utils.presence_timeline import (
            append_transition,
            parse_transitions,
            serialize_transitions,
        )
        from datetime import datetime, timedelta

        session = self.get_session()
        transitions_appended = 0
        updated_days = 0
        touched_keys = set()
        try:
            for row in presence_rows:
                uid = row["user_id"]
                day = row["date"]
                sampled_at = row["sampled_at"]
                is_active = 1 if row.get("is_active") else 0

                daily_id = f"TPD-{uid}-{day}"
                daily = session.query(TeamsPresenceDailyModel).filter_by(id=daily_id).first()
                if not daily:
                    daily = TeamsPresenceDailyModel(
                        id=daily_id,
                        user_id=uid,
                        date=day,
                        first_active_at=None,
                        last_active_at=None,
                        active_minutes=0.0,
                        sample_count=0,
                        last_is_active=None,
                        last_sampled_at=None,
                        transitions="[]",
                    )
                    session.add(daily)

                prev_active = daily.last_is_active
                prev_sampled = daily.last_sampled_at

                if prev_active is not None and int(prev_active) == 1 and is_active == 1 and prev_sampled:
                    p_dt = parse_sample_ts(prev_sampled)
                    c_dt = parse_sample_ts(sampled_at)
                    if p_dt and c_dt:
                        daily.active_minutes = float(daily.active_minutes or 0.0) + minutes_between(p_dt, c_dt)

                daily.sample_count = int(daily.sample_count or 0) + 1
                daily.last_is_active = is_active
                daily.last_sampled_at = sampled_at

                if is_active:
                    disp = format_ist_display(parse_sample_ts(sampled_at) or datetime.utcnow())
                    if not daily.first_active_at:
                        daily.first_active_at = disp
                    daily.last_active_at = disp

                # Embed flip on the same day-row (like sign_in_logs.swipes)
                flipped = prev_active is None or int(prev_active) != is_active
                if flipped:
                    touched_keys.add((uid, day))
                    timeline = parse_transitions(daily.transitions)
                    before = len(timeline)
                    timeline = append_transition(timeline, sampled_at, bool(is_active))
                    if len(timeline) > before:
                        daily.transitions = serialize_transitions(timeline)
                        transitions_appended += 1

                updated_days += 1

            retention = int(settings.TEAMS_PRESENCE_RETENTION_DAYS or 30)
            # Use IST calendar day for cutoff consistency with stored `date`
            try:
                from app.utils.helpers import ist_now
                today = ist_now().date()
            except Exception:
                today = datetime.utcnow().date()
            cutoff = (today - timedelta(days=retention)).strftime("%Y-%m-%d")
            purged = (
                session.query(TeamsPresenceDailyModel)
                .filter(TeamsPresenceDailyModel.date < cutoff)
                .delete(synchronize_session=False)
            )

            # Re-fuse calendar: settle past days (force_finalize=True) and refresh live day first sign-in (force_finalize=False)
            fused_n = 0
            if getattr(settings, "ENABLE_PRESENCE_HOUR_FUSION", True) and touched_keys:
                from app.utils.helpers import ist_today as _ist_today
                from app.utils.swipes import parse_swipes
                today_s = _ist_today()
                for uid, day in touched_keys:
                    if day > today_s:
                        continue
                    try:
                        swipe_row = session.query(SignInLogModel).filter_by(user_id=uid, date=day).first()
                        rich = parse_swipes(swipe_row.swipes) if swipe_row else []
                        self._write_calendar_from_fusion(
                            session, uid, day, rich, force_finalize=(day < today_s)
                        )
                        fused_n += 1
                    except Exception as fe:
                        print(f"[Teams Presence] calendar re-fuse {uid}/{day}: {fe}", flush=True)

            session.commit()
            return {
                "transitions_appended": transitions_appended,
                "samples_saved": transitions_appended,  # backward-compat for cron logs
                "daily_touched": updated_days,
                "calendar_refused": fused_n,
                "rows_purged": int(purged or 0),
                "retention_days": retention,
                "retention_cutoff": cutoff,
            }
        except Exception as e:
            session.rollback()
            raise e
        finally:
            session.close()

    def get_teams_presence_daily_map(
        self,
        user_ids: list,
        start_date: str,
        end_date: str,
        include_transitions: bool = False,
    ) -> dict:
        """Return {(user_id, date): daily_dict} for matrix/daily attachment."""
        if not user_ids:
            return {}
        from app.services.presence import binary_status
        from app.utils.presence_timeline import parse_transitions

        session = self.get_session()
        try:
            rows = (
                session.query(TeamsPresenceDailyModel)
                .filter(
                    TeamsPresenceDailyModel.user_id.in_(user_ids),
                    TeamsPresenceDailyModel.date >= start_date,
                    TeamsPresenceDailyModel.date <= end_date,
                )
                .all()
            )
            out = {}
            for r in rows:
                active = int(r.last_is_active or 0) == 1
                status = binary_status(active) if r.last_is_active is not None else None
                entry = {
                    "first_active_at": r.first_active_at,
                    "last_active_at": r.last_active_at,
                    "active_minutes": float(r.active_minutes or 0.0),
                    "active_hours": round(float(r.active_minutes or 0.0) / 60.0, 2),
                    "sample_count": int(r.sample_count or 0),
                    "last_availability": status,
                    "last_activity": None,
                    "last_is_active": 1 if active else 0,
                }
                if include_transitions:
                    entry["transitions"] = parse_transitions(getattr(r, "transitions", None))
                out[(r.user_id, r.date)] = entry
            return out
        finally:
            session.close()

    def compute_calendar_kpis(self, target_date: str) -> dict:
        """
        Fast KPI aggregation from daily_user_calendar.
        Avoids full compute_daily_attendance over the whole tenant.
        """
        session = self.get_session()
        try:
            total_emp = session.query(UserModel).count()
            cals = (
                session.query(DailyUserCalendarModel)
                .filter(DailyUserCalendarModel.date == target_date)
                .all()
            )
            present = 0
            late = 0
            wfo = 0
            wfh = 0
            hours_sum = 0.0
            hours_n = 0
            default_rules = self.get_shift_rules("Mumbai") or {}
            try:
                day = datetime.strptime(target_date, "%Y-%m-%d").date()
            except Exception:
                day = datetime.utcnow().date()
            for c in cals:
                st = (c.status or "").strip().lower()
                hrs = float(c.active_time or 0.0)
                is_wfh = "wfh" in st
                is_half = "half" in st
                is_weekendish = "weekend" in st or "holiday" in st
                is_absentish = "absent" in st or "leave" in st
                is_present = (
                    not is_weekendish
                    and not is_absentish
                    and (is_wfh or is_half or "present" in st or "late" in st or bool(c.in_time))
                )
                if not is_present:
                    continue
                present += 1
                hours_sum += hrs
                hours_n += 1
                if is_wfh:
                    wfh += 1
                else:
                    wfo += 1
                is_late = "late" in st
                if not is_late and c.in_time:
                    try:
                        p_in = datetime.strptime(c.in_time.strip(), "%I:%M %p").time()
                        s_start = datetime.strptime(
                            default_rules.get("shift_start") or "09:30:00", "%H:%M:%S"
                        ).time()
                        grace = int(
                            default_rules.get("late_grace_minutes")
                            if default_rules.get("late_grace_minutes") is not None
                            else 15
                        )
                        cutoff = (datetime.combine(day, s_start) + timedelta(minutes=grace)).time()
                        is_late = p_in > cutoff
                    except Exception:
                        is_late = False
                if is_late:
                    late += 1

            on_time = max(0, present - late)
            avg_hours = round(hours_sum / max(1, hours_n), 1) if hours_n else 0.0
            rate = round((present / max(1, total_emp)) * 100, 1) if total_emp else 0.0
            return {
                "total_employees": total_emp,
                "present_today": present,
                "attendance_rate": rate,
                "on_time_count": on_time,
                "late_count": late,
                "wfo_count": wfo,
                "wfh_count": wfh,
                "avg_work_hours": avg_hours,
                "interrupted_or_failed_logins": 0,
                "trusted_device_punches": present,
                "proxy_flagged_punches": 0,
                "device_trust_rate": 100.0 if present else 0.0,
                "wfo_on_time": max(0, wfo - min(late, wfo)),
                "wfo_late": min(late, wfo),
            }
        finally:
            session.close()




sql_db = SqlDataStore()
