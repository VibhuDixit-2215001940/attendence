from typing import Optional
from fastapi import APIRouter, UploadFile, File, HTTPException
from app.database import sql_db
from app.services.parser import parse_intune_csv

router = APIRouter(tags=["Logs & Ingestion"])

@router.get("/logs")
def get_raw_logs(
    page: int = 1,
    limit: int = 25,
    user: Optional[str] = None,
    app_name: Optional[str] = None,
    date: Optional[str] = None,
    personal: bool = False
):
    target_user_ids = None
    if user:
        u_low = user.strip().lower()
        all_emps = sql_db.get_employees()
        matched = [e.id for e in all_emps if u_low in e.name.lower() or u_low in e.email.lower() or u_low == e.id.lower()]
        target_user_ids = matched if matched else ["NO_MATCH"]

    all_logs = sql_db.get_logs_filtered(start_date=date, end_date=date, user_ids=target_user_ids) if (date or target_user_ids) else sql_db.get_logs()
    filtered = all_logs
    if app_name:
        a_low = app_name.lower()
        filtered = [l for l in filtered if a_low in l.app_display_name.lower()]

    total_count = len(filtered)
    start_idx = (page - 1) * limit
    end_idx = start_idx + limit
    page_slice = filtered[start_idx:end_idx]

    lean_logs = []
    for l in page_slice:
        item = {
            "id": l.id,
            "created_date_time": l.created_date_time,
            "app_display_name": l.app_display_name,
            "ip_address": l.ip_address,
            "city": l.city,
            "country": l.country,
        }
        if not personal:
            item["user_display_name"] = l.user_display_name
            item["user_principal_name"] = l.user_principal_name
        lean_logs.append(item)

    return {
        "total": total_count,
        "page": page,
        "limit": limit,
        "logs": lean_logs
    }

@router.post("/upload")
async def upload_intune_logs(file: UploadFile = File(...)):
    try:
        content = await file.read()
        text_content = content.decode("utf-8", errors="ignore")
        emps, logs = parse_intune_csv(text_content)
        
        if not logs:
            raise HTTPException(status_code=400, detail="No valid sign-in logs parsed from file.")
            
        sql_db.save_imported_data(emps, logs)
        
        return {
            "message": f"Successfully parsed and saved {len(logs)} logs across {len(emps)} employees to SQL database.",
            "total_employees": len(sql_db.get_employees()),
            "total_logs": sql_db.count_logs()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Upload error: {str(e)}")
