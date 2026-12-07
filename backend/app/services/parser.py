import csv
import io
import json
import uuid
from typing import List, Tuple
from app.models import SignInLog, Employee

def parse_intune_csv(content: str) -> Tuple[List[Employee], List[SignInLog]]:
    """
    Parses CSV exported from Microsoft Intune / Entra ID Sign-In logs.
    """
    f = io.StringIO(content)
    reader = csv.DictReader(f)
    
    logs: List[SignInLog] = []
    employees_map = {}
    
    for row in reader:
        # Flexible key matching for varied Entra ID CSV formats
        row_lower = {k.strip().lower(): v.strip() for k, v in row.items() if k}
        
        created_time = (
            row_lower.get("date") or 
            row_lower.get("date (utc)") or 
            row_lower.get("createddatetime") or 
            row_lower.get("time") or ""
        )
        upn = (
            row_lower.get("user principal name") or 
            row_lower.get("userprincipalname") or 
            row_lower.get("username") or 
            row_lower.get("user") or ""
        )
        display_name = (
            row_lower.get("user") or 
            row_lower.get("user display name") or 
            row_lower.get("userdisplayname") or 
            upn.split("@")[0]
        )
        app = (
            row_lower.get("application") or 
            row_lower.get("app display name") or 
            row_lower.get("appdisplayname") or "Office 365"
        )
        status_val = row_lower.get("status") or "Success"
        error_code_val = 0
        try:
            error_code_val = int(row_lower.get("sign-in error code") or row_lower.get("error code") or 0)
        except ValueError:
            error_code_val = 0
            
        ip = (
            row_lower.get("ip address") or 
            row_lower.get("ipaddress") or 
            row_lower.get("ip") or ""
        )
        location_raw = row_lower.get("location") or "Remote, India"
        city = location_raw.split(",")[0].strip() if "," in location_raw else location_raw
        
        req_id = row_lower.get("request id") or row_lower.get("id") or str(uuid.uuid4())[:8]
        
        if not upn:
            continue
            
        # Register employee if new
        if upn not in employees_map:
            emp_id = f"EMP{len(employees_map) + 1:03d}"
            employees_map[upn] = Employee(
                id=emp_id,
                name=display_name,
                email=upn,
                department="General",
                role="Employee",
                office_location="Headquarters"
            )
            
        logs.append(SignInLog(
            id=req_id,
            created_date_time=created_time,
            user_principal_name=upn,
            user_display_name=display_name,
            app_display_name=app,
            status=status_val,
            error_code=error_code_val,
            failure_reason=None if error_code_val == 0 else f"Error code {error_code_val}",
            ip_address=ip,
            city=city,
            country="India",
            is_interactive=True,
            device_os=row_lower.get("operating system") or None,
            is_compliant=None,
            is_managed=None,
            device_id=None,
        ))
        
    return list(employees_map.values()), logs
