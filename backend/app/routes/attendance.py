import uuid
import math
from datetime import datetime, timedelta
from typing import Optional, List
from pydantic import BaseModel
from fastapi import APIRouter, Query, HTTPException

from app.models import (
    KpiMetrics, MatrixResponse, MatrixCell, AttendanceRecord, PersonalAttendanceSummary, DailyAttendanceResponse, ResolveIncidentRequest
)
from app.database import sql_db
from app.services.attendance import compute_daily_attendance, compute_personal_attendance
from app.services.analytics import compute_kpis, generate_attendance_matrix
from app.utils.helpers import ist_today, ist_yesterday, ist_now

router = APIRouter(tags=["Attendance"])

class RegularizeRequest(BaseModel):
    employee_id: str
    date: str
    reason: str
    punch_type: str = "Full Day"
    requested_in: Optional[str] = "09:30 AM"
    requested_out: Optional[str] = "06:30 PM"
    remarks: Optional[str] = None

def get_default_date() -> str:
    return ist_today()

@router.get("/kpis", response_model=KpiMetrics)
def get_kpi_metrics(date_str: Optional[str] = Query(None, alias="date")):
    target_date = date_str or get_default_date()
    # Fast path: aggregate from daily_user_calendar (no full-tenant attendance recompute)
    try:
        metrics = sql_db.compute_calendar_kpis(target_date)
        return KpiMetrics(**metrics)
    except Exception as e:
        print(f"[KPIs] calendar fast path failed ({e}); falling back", flush=True)
        sql_db.ensure_date_logs(target_date)
        emps = sql_db.get_employees()
        logs = sql_db.get_logs_filtered(start_date=target_date, end_date=target_date)
        rules = sql_db.get_shift_rules()
        records = compute_daily_attendance(logs, emps, target_date, rules)
        return compute_kpis(records, logs, target_date)

@router.get("/attendance/daily", response_model=DailyAttendanceResponse)
def get_daily_attendance(
    date_str: Optional[str] = Query(None, alias="date"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=0),
    search: Optional[str] = Query(None),
    status: Optional[str] = Query(None)
):
    target_date = date_str or get_default_date()
    sql_db.ensure_date_logs(target_date)
    
    # 1. Fetch paginated employees directly from SQL matching search term and status
    page_emps, total_records, _ = sql_db.get_employees_paginated(
        page=page,
        limit=limit,
        search=search,
        status=status,
        target_date=target_date
    )
    
    # 2. Fetch logs ONLY for these employees on the selected date
    user_ids = [e.id for e in page_emps]
    logs = sql_db.get_logs_filtered(start_date=target_date, end_date=target_date, user_ids=user_ids)
    rules = sql_db.get_shift_rules()
    
    # 3. Compute dynamic attendance records for this page of employees
    records = compute_daily_attendance(logs, page_emps, target_date, rules)
    
    # 4. Total pages
    total_pages = max(1, math.ceil(total_records / limit)) if limit > 0 else 1
    
    # 5. Compliance counts (unverified is neither trusted nor flagged)
    flagged = sum(1 for r in records if r.device_trust_status == "flagged_unmanaged")
    trusted = sum(1 for r in records if r.device_trust_status == "trusted")

    return DailyAttendanceResponse(
        records=records,
        total=total_records,
        page=page,
        limit=limit,
        total_pages=total_pages,
        trusted_count=max(0, trusted),
        flagged_count=flagged
    )

@router.get("/attendance/available-months")
def get_available_months():
    """Returns only the months/years and dates available in attendance.db."""
    return {"months": sql_db.get_available_months()}

@router.get("/attendance/matrix", response_model=MatrixResponse)
def get_matrix_data(
    start_date: str = Query("2026-11-11"),
    end_date: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(25, ge=0),
    search: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    status: Optional[str] = Query(None, description="Filter employees by today's matrix status: P, HD, WFH, A, WO, L"),
    include_swipes: bool = Query(False, description="Include full swipe arrays (heavy). Default false for list; true for export."),
):
    target_end = end_date or get_default_date()
    # Status legend filters always apply to IST today (live day), not the month range end.
    status_date = get_default_date()
    page_emps, total_records, all_departments = sql_db.get_employees_paginated(
        page=page,
        limit=limit,
        search=search,
        department=department,
        status=status,
        target_date=status_date if status else None,
    )
    # Skip expensive flattened log expand for lean list — calendar + day-row swipes power the matrix
    logs = []
    if include_swipes:
        user_ids = [e.id for e in page_emps]
        logs = sql_db.get_logs_filtered(start_date=start_date, end_date=target_end, user_ids=user_ids)
    rules = sql_db.get_shift_rules()
    return generate_attendance_matrix(
        start_date=start_date,
        end_date=target_end,
        employees=page_emps,
        logs=logs,
        shift_rules=rules,
        page=page,
        limit=limit,
        search=search,
        department=department,
        pre_paginated=True,
        total_override=total_records,
        departments_override=all_departments,
        include_swipes=include_swipes,
    )


@router.get("/attendance/matrix/cell", response_model=MatrixCell)
def get_matrix_cell_detail(
    user_id: str = Query(...),
    date: str = Query(..., description="YYYY-MM-DD"),
):
    """Lazy-load full swipe stream + presence for one matrix cell (drawer)."""
    from app.services.analytics import build_matrix_cell_detail
    cell = build_matrix_cell_detail(user_id=user_id, date_str=date)
    if cell is None:
        raise HTTPException(status_code=404, detail="Employee or day not found")
    return cell

@router.get("/attendance/personal", response_model=PersonalAttendanceSummary)
def get_personal_attendance(
    identifier: Optional[str] = Query(None),
    email: Optional[str] = Query(None),
    date_str: Optional[str] = Query(None, alias="date")
):
    """Employee self-service attendance endpoint (real Graph-derived records only)."""
    target_date = date_str or get_default_date()
    sql_db.ensure_date_logs(target_date)
    user_key = (identifier or email or "").strip()
    if not user_key:
        raise HTTPException(status_code=400, detail="identifier or email is required.")
    emps = sql_db.get_employees()
    logs = sql_db.get_logs_filtered(start_date="2026-11-11", end_date=target_date)
    rules = sql_db.get_shift_rules()

    summary = compute_personal_attendance(user_key, target_date, emps, logs, rules)
    if not summary:
        raise HTTPException(status_code=404, detail=f"Employee '{user_key}' not found.")
            
    return summary

@router.post("/attendance/finalize-eod")
def manual_finalize_eod(date_str: Optional[str] = Query(None)):
    """Manually triggers End-of-Day settlement for a concluded date, finalizing final punch_outs."""
    settled = sql_db.finalize_daily_attendance(date_str)
    return {
        "status": "success",
        "message": f"Finalized EOD attendance records: {settled} employees sealed.",
        "settled_count": settled,
        "date": date_str or ist_yesterday()
    }

@router.post("/attendance/regularize")
def submit_regularization(payload: RegularizeRequest):
    """Submits a greytHR attendance regularization / OD request."""
    return {
        "status": "Submitted",
        "request_id": f"REG-{uuid.uuid4().hex[:8].upper()}",
        "message": f"Attendance regularization request for {payload.date} submitted to Manager / HR approval.",
        "details": payload.dict(),
        "created_at": ist_now().strftime("%Y-%m-%d %H:%M:%S")
    }

@router.get("/attendance/buddy-punch")
def get_buddy_punch_incidents(date_str: Optional[str] = Query(None, alias="date")):
    """Device Compliance tab: compliance alerts + buddy-punch (signer ≠ device owner)."""
    target_date = date_str or get_default_date()
    emps = sql_db.get_employees()
    logs = sql_db.get_logs_filtered(start_date=target_date, end_date=target_date)
    rules = sql_db.get_shift_rules()
    records = compute_daily_attendance(logs, emps, target_date, rules)
    flagged = []
    for r in records:
        if r.device_trust_status == "flagged_unmanaged" or r.buddy_punch_flag:
            flag_info = r.buddy_punch_flag or {}
            category = (flag_info.get("category") or "").strip().lower()
            type_l = (flag_info.get("type") or "").lower()
            if not category:
                category = "buddy_punch" if "buddy" in type_l else "compliance"

            assigned_label = (r.assigned_device_name or r.assigned_device_id or "").strip()
            if assigned_label.lower().startswith("cleanmax device ("):
                assigned_label = assigned_label[len("CleanMax Device ("):-1] if assigned_label.endswith(")") else assigned_label
            assigned_label = assigned_label or "No assigned Intune serial"
            assigned_id = (r.assigned_device_id or "").strip() or None
            # Avoid repeating the same serial/model twice in the UI
            if assigned_id and (
                assigned_id == assigned_label
                or assigned_id in assigned_label
                or assigned_label in assigned_id
            ):
                assigned_id = None

            os_label = (r.device_os or "").strip() or None
            reason = (
                flag_info.get("host_employee")
                or (r.anomalies[0] if r.anomalies else None)
                or flag_info.get("type")
                or "Device compliance alert"
            )
            detected_label = (r.punch_device_name or "").strip() or os_label or "Unknown device"
            # If punch_device_name was the full reason string, prefer OS / type for the title line
            if detected_label.lower().startswith("graph reported") or detected_label == reason:
                detected_label = (
                    flag_info.get("device_owner_label")
                    or os_label
                    or flag_info.get("type")
                    or "Flagged device"
                )

            severity = "High" if category == "buddy_punch" or "mismatch" in type_l or "buddy" in type_l else "Medium"

            flagged.append({
                "id": f"INC-{r.employee_id}-{target_date}",
                "employee_id": r.employee_id,
                "employee_name": r.employee_name,
                "department": r.department,
                "punch_time": r.punch_in or "—",
                "ip_address": r.primary_ip or "—",
                "severity": severity,
                "category": category,  # compliance | buddy_punch
                "type": flag_info.get("type", "Device compliance alert"),
                "device_os": os_label,
                "device_owner_upn": flag_info.get("device_owner_upn"),
                "signer_upn": flag_info.get("signer_upn"),
                "detected_device": {
                    "id": r.punch_device_id or None,
                    "model": detected_label,
                    "reason": reason,
                    "owner_upn": flag_info.get("device_owner_upn"),
                    "owner_label": flag_info.get("device_owner_label"),
                },
                "assigned_device": {
                    "id": assigned_id,
                    "model": assigned_label,
                },
                "delta_note": reason,
                "audit_explanation": reason,
                "status": "pending"
            })
    return flagged

@router.post("/attendance/buddy-punch/resolve")
def resolve_buddy_punch(payload: ResolveIncidentRequest):
    """Resolves or records an HR governance decision for a device trust incident."""
    return {
        "success": True,
        "incidentId": payload.incidentId,
        "decision": payload.decision,
        "remarks": payload.remarks,
        "message": f"Incident {payload.incidentId} recorded as '{payload.decision}' in CleanMax HR Governance log."
    }

