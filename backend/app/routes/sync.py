from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Query, HTTPException
from app.config import settings
from app.database import sql_db
from app.services.graph import graph_client

router = APIRouter(prefix="/sync", tags=["Azure / Microsoft Graph Sync"])

@router.get("/status")
def get_sync_status():
    """Returns Azure tenant connection status, delta token status and sync telemetry."""
    emps = sql_db.get_employees()
    total_logs = sql_db.count_logs()
    state = sql_db.get_sync_state("users_delta")
    return {
        "tenant_id": settings.AZURE_TENANT_ID,
        "is_configured": bool(settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET),
        "total_employees": len(emps),
        "total_sign_in_logs": total_logs,
        "organization": "CMES (CleanMax)",
        "delta_sync_ready": bool(state and state.get("delta_link")),
        "last_sync": state.get("last_sync_time") if state else datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }

@router.post("/live")
def run_live_sync(
    max_users: int = Query(200, ge=10, le=1000), 
    max_logs: int = Query(4000, ge=50, le=10000),
    target_date: Optional[str] = Query(None, description="Target YYYY-MM-DD date to sync attendance for")
):
    """Executes full immediate synchronization of CleanMax employees & live sign-in telemetry."""
    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        raise HTTPException(status_code=400, detail="Azure AD tenant credentials are not configured in backend/.env")
    try:
        res = graph_client.sync_live_telemetry(sql_db, max_users=max_users, max_logs=max_logs, target_date_str=target_date)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Live sync error: {str(e)}")

@router.post("/delta")
def run_delta_sync():
    """
    Executes automated Microsoft Graph delta synchronization.
    Fetches ONLY new employees, updated titles/departments, or deactivated accounts.
    """
    try:
        result = graph_client.sync_delta_users(sql_db)
        return {
            "status": "success",
            "message": f"Delta sync complete ({result['mode']}): +{result['added']} added, ~{result['updated']} updated, -{result['removed']} removed.",
            "metrics": result
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Delta sync error: {str(e)}")

@router.post("/users")
def sync_users_from_graph(max_users: int = Query(100, ge=10, le=500), replace_demo: bool = Query(True)):
    """Synchronizes live corporate employees from CleanMax Microsoft Graph API."""
    try:
        live_users = graph_client.fetch_users(max_users=max_users)
        if not live_users:
            raise HTTPException(status_code=400, detail="No active CleanMax corporate employees found from Microsoft Graph.")
        
        count = sql_db.sync_live_employees(live_users, replace_demo=replace_demo)
        return {
            "status": "success",
            "message": f"Successfully synced {count} CleanMax employees from Microsoft Graph into attendance database.",
            "synced_count": count,
            "sample_employees": live_users[:5]
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Graph sync error: {str(e)}")

@router.post("/migrate-rich-swipes")
def migrate_rich_swipes():
    """
    Upgrade legacy time-only swipe arrays to rich {time, ip, app} objects and
    recompute office-priority primary IP anchors. Does not invent lost per-pulse IPs —
    run POST /sync/live (or scripts/backfill_rich_swipes.py) afterwards to restore authentic Intune IPs.
    """
    try:
        metrics = sql_db.migrate_legacy_swipes_to_rich()
        return {
            "status": "success",
            "message": "Legacy swipe rows upgraded to rich format with office-priority primary anchors.",
            "metrics": metrics,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Rich swipe migration error: {str(e)}")
