"""Flush local SQLite tables and load a self-contained demo dataset."""

from __future__ import annotations

import json
import random
from datetime import datetime, timedelta
from typing import Any, Dict, List

from app.utils.helpers import ist_today

OFFICE_IP = "103.21.244.12"
WFH_IP = "49.36.112.88"
APPS = ["Microsoft Teams", "Outlook", "Office 365 Portal", "SharePoint Online", "OneDrive"]

DEMO_EMPLOYEES: List[Dict[str, Any]] = [
    {
        "id": "EMP-001",
        "name": "Jordan Blake",
        "email": "jordan.blake@attendance.local",
        "department": "Administration",
        "job_title": "IT Operations Lead",
        "office_location": "Mumbai",
        "device_serial_number": "ATT-LAP-1001",
    },
    {
        "id": "EMP-002",
        "name": "Priya Sharma",
        "email": "priya.sharma@attendance.local",
        "department": "Human Resources",
        "job_title": "HR Operations Manager",
        "office_location": "Mumbai",
        "device_serial_number": "ATT-LAP-1002",
    },
    {
        "id": "EMP-003",
        "name": "Noah Patel",
        "email": "noah.patel@attendance.local",
        "department": "Engineering",
        "job_title": "Software Engineer",
        "office_location": "Bengaluru",
        "device_serial_number": "ATT-LAP-1003",
    },
    {
        "id": "EMP-004",
        "name": "Maya Chen",
        "email": "maya.chen@attendance.local",
        "department": "Engineering",
        "job_title": "Frontend Developer",
        "office_location": "Bengaluru",
        "device_serial_number": "ATT-LAP-1004",
    },
    {
        "id": "EMP-005",
        "name": "Samir Khan",
        "email": "samir.khan@attendance.local",
        "department": "Sales",
        "job_title": "Account Executive",
        "office_location": "Gurugram",
        "device_serial_number": "ATT-LAP-1005",
    },
    {
        "id": "EMP-006",
        "name": "Elena Rossi",
        "email": "elena.rossi@attendance.local",
        "department": "Finance",
        "job_title": "Financial Analyst",
        "office_location": "Mumbai",
        "device_serial_number": "ATT-LAP-1006",
    },
    {
        "id": "EMP-007",
        "name": "Chris Okonkwo",
        "email": "chris.okonkwo@attendance.local",
        "department": "Operations",
        "job_title": "Ops Coordinator",
        "office_location": "Gurugram",
        "device_serial_number": "ATT-LAP-1007",
    },
    {
        "id": "EMP-008",
        "name": "Aisha Rahman",
        "email": "aisha.rahman@attendance.local",
        "department": "Marketing",
        "job_title": "Marketing Specialist",
        "office_location": "Mumbai",
        "device_serial_number": "ATT-LAP-1008",
    },
    {
        "id": "EMP-009",
        "name": "Daniel Park",
        "email": "daniel.park@attendance.local",
        "department": "Engineering",
        "job_title": "DevOps Engineer",
        "office_location": "Bengaluru",
        "device_serial_number": "ATT-LAP-1009",
    },
    {
        "id": "EMP-010",
        "name": "Sofia Alvarez",
        "email": "sofia.alvarez@attendance.local",
        "department": "Customer Success",
        "job_title": "Success Manager",
        "office_location": "Gurugram",
        "device_serial_number": "ATT-LAP-1010",
    },
    {
        "id": "EMP-011",
        "name": "Liam Nguyen",
        "email": "liam.nguyen@attendance.local",
        "department": "Engineering",
        "job_title": "QA Engineer",
        "office_location": "Bengaluru",
        "device_serial_number": "ATT-LAP-1011",
    },
    {
        "id": "EMP-012",
        "name": "Hannah Brooks",
        "email": "hannah.brooks@attendance.local",
        "department": "Human Resources",
        "job_title": "People Partner",
        "office_location": "Mumbai",
        "device_serial_number": "ATT-LAP-1012",
    },
]

# Login accounts used by auth.py — not shown on the login page.
DEMO_AUTH_HINTS = [
    {"role": "superadmin", "email": "admin@attendance.local", "password": "DemoAdmin1!"},
    {"role": "hr", "email": "hr@attendance.local", "password": "DemoHr1!"},
    {"role": "employee", "email": "noah.patel@attendance.local", "password": "DemoEmp1!"},
]


def _persona_for_index(idx: int) -> str:
    # Mix of office / late / WFH / half-day / absent patterns
    patterns = ["office", "office", "late", "wfh", "office", "half", "office", "absent", "wfh", "office"]
    return patterns[idx % len(patterns)]


def _swipes_for_day(day: datetime, persona: str, rng: random.Random) -> List[Dict[str, Any]]:
    if persona == "absent":
        return []

    if persona == "late":
        in_h, in_m = 10, rng.randint(5, 25)
        out_h, out_m = 18, rng.randint(35, 55)
        ip = OFFICE_IP
    elif persona == "wfh":
        in_h, in_m = 9, rng.randint(20, 40)
        out_h, out_m = 18, rng.randint(10, 40)
        ip = WFH_IP
    elif persona == "half":
        in_h, in_m = 9, rng.randint(25, 40)
        out_h, out_m = 13, rng.randint(20, 50)
        ip = OFFICE_IP
    else:
        in_h, in_m = 9, rng.randint(15, 40)
        out_h, out_m = 18, rng.randint(20, 50)
        ip = OFFICE_IP

    pulses = [
        {"time": f"{in_h:02d}:{in_m:02d}:{rng.randint(0, 59):02d}", "ip": ip, "app": rng.choice(APPS)},
        {
            "time": f"{(in_h + 2) % 24:02d}:{rng.randint(0, 59):02d}:{rng.randint(0, 59):02d}",
            "ip": ip,
            "app": rng.choice(APPS),
        },
        {"time": f"{out_h:02d}:{out_m:02d}:{rng.randint(0, 59):02d}", "ip": ip, "app": rng.choice(APPS)},
    ]
    # Keep chronological order
    pulses.sort(key=lambda s: s["time"])
    return pulses


def flush_and_seed(store, days: int = 21) -> Dict[str, Any]:
    """Wipe attendance tables and insert demo users + swipe calendar history."""
    from app.database import (
        UserModel,
        SignInLogModel,
        DailyUserCalendarModel,
        LocationShiftMappingModel,
        SyncStateModel,
        TeamsPresenceDailyModel,
        DeviceRegistryModel,
    )

    session = store.get_session()
    try:
        for model in (
            TeamsPresenceDailyModel,
            DeviceRegistryModel,
            DailyUserCalendarModel,
            SignInLogModel,
            SyncStateModel,
            UserModel,
            LocationShiftMappingModel,
        ):
            session.query(model).delete()
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

    store.invalidate_cache()

    # Shift rules with a corporate IP so office vs WFH classification works
    session = store.get_session()
    try:
        for loc, rule_id in (("Default", "default"), ("Mumbai", "loc-mumbai"), ("Bengaluru", "loc-blr"), ("Gurugram", "loc-ggm")):
            session.add(
                LocationShiftMappingModel(
                    id=rule_id,
                    office_location=loc,
                    shift_start_time="09:30:00",
                    shift_end_time="18:30:00",
                    full_day_hours=8.0,
                    half_day_hours=4.0,
                    corporate_office_ips=OFFICE_IP,
                    lunch_deduction_hours=0.75,
                    timing_buffer_minutes=15,
                )
            )
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

    # Users (preserve stable IDs)
    session = store.get_session()
    try:
        for emp in DEMO_EMPLOYEES:
            session.add(
                UserModel(
                    id=emp["id"],
                    name=emp["name"],
                    email=emp["email"],
                    department=emp["department"],
                    role=emp["job_title"],
                    office_location=emp["office_location"],
                    device_serial_number=emp.get("device_serial_number"),
                )
            )
        # Device registry for buddy-punch demo rows
        for emp in DEMO_EMPLOYEES:
            serial = emp.get("device_serial_number") or f"ATT-{emp['id']}"
            device_id = f"aad-device-{emp['id'].lower()}"
            session.add(
                DeviceRegistryModel(
                    azure_ad_device_id=device_id,
                    owner_upn=emp["email"],
                    serial_number=serial,
                    model="Demo Laptop",
                    serial_label=f"{serial} (Demo Laptop)",
                    device_name=f"{emp['name'].split()[0]}-Laptop",
                    operating_system="Windows",
                    updated_at=datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"),
                )
            )
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

    store.invalidate_cache()

    today = datetime.strptime(ist_today(), "%Y-%m-%d")
    rng = random.Random(42)
    log_dicts: List[dict] = []

    for day_offset in range(days - 1, -1, -1):
        day = today - timedelta(days=day_offset)
        if day.weekday() >= 5:
            continue
        for idx, emp in enumerate(DEMO_EMPLOYEES):
            persona = _persona_for_index(idx + day_offset)
            # Soften absences so matrix still looks populated
            if persona == "absent" and rng.random() < 0.55:
                persona = "office"
            for swipe in _swipes_for_day(day, persona, rng):
                hh, mm, ss = swipe["time"].split(":")
                created = day.replace(hour=int(hh), minute=int(mm), second=int(ss))
                device_id = f"aad-device-{emp['id'].lower()}"
                # Occasional mismatched device for buddy-punch flags
                if emp["id"] == "EMP-005" and persona == "office" and rng.random() < 0.35:
                    device_id = f"aad-device-{DEMO_EMPLOYEES[2]['id'].lower()}"
                log_dicts.append(
                    {
                        "user_principal_name": emp["email"],
                        "created_date_time": created.isoformat(),
                        "ip_address": swipe["ip"],
                        "app_display_name": swipe["app"],
                        "device_os": "Windows",
                        "is_compliant": True,
                        "is_managed": True,
                        "device_id": device_id,
                    }
                )

    saved = store.save_live_sign_in_logs(log_dicts, replace_demo=True)

    # Finalize every past weekday so statuses settle
    for day_offset in range(days - 1, 0, -1):
        day = today - timedelta(days=day_offset)
        if day.weekday() >= 5:
            continue
        store.finalize_daily_attendance(day.strftime("%Y-%m-%d"))

    store.invalidate_cache()
    employees = store.get_employees()
    return {
        "employees": len(employees),
        "swipe_days_written": saved,
        "days": days,
        "auth_hints": DEMO_AUTH_HINTS,
    }
