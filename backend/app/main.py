import asyncio
import os
from datetime import datetime
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings, crawler_should_run, is_serverless_runtime
from app.database import sql_db, DB_PATH
from app.middleware import ProcessTimeMiddleware
from app.routes import api_router
from app.services.crawler import scheduled_delta_crawler_job, scheduled_teams_presence_job
from app.utils.helpers import ist_today, ist_now


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Start Graph crawler + Teams presence poller on persistent (non-serverless) hosts."""
    background_tasks = []
    if crawler_should_run():
        background_tasks.append(asyncio.create_task(scheduled_delta_crawler_job()))
        print("[App] Background crawler task started.", flush=True)
        if settings.ENABLE_TEAMS_PRESENCE:
            background_tasks.append(asyncio.create_task(scheduled_teams_presence_job()))
            print("[App] Teams presence poller started (Graph v1.0).", flush=True)
    else:
        print(
            "[App] Background crawler disabled "
            f"(serverless={is_serverless_runtime()}, ENABLE_CRAWLER={settings.ENABLE_CRAWLER}). "
            "Use /api/cron/sync and /api/cron/midnight-settlement from an external scheduler "
            "against a persistent host (Railway).",
            flush=True,
        )
    try:
        yield
    finally:
        for task in background_tasks:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="Intune Attendance Portal API (SQL Database)",
    description="CleanMax DPR-style SQLite database for Microsoft Intune / Entra ID telemetry attendance management with Role-Based Access.",
    version="2.2.0",
    lifespan=lifespan,
)

app.add_middleware(ProcessTimeMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
def health_check():
    emps = sql_db.get_employees()
    total_logs = sql_db.count_logs()
    rules = sql_db.get_shift_rules()
    return {
        "status": "healthy",
        "database": f"sqlite ({DB_PATH})",
        "total_employees": len(emps),
        "total_logs": total_logs,
        "shift_rules": rules,
        "current_server_date": datetime.now().strftime("%Y-%m-%d"),
        "current_ist_date": ist_today(),
        "current_ist_time": ist_now().strftime("%Y-%m-%d %H:%M:%S"),
        "baseline_date": "2026-11-11",
        "crawler_enabled": crawler_should_run(),
        "serverless": is_serverless_runtime(),
        "azure_configured": bool(
            settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET
        ),
        "cron_auth_required": bool((settings.CRON_SECRET or "").strip()),
        "teams_presence_enabled": bool(settings.ENABLE_TEAMS_PRESENCE and crawler_should_run()),
        "runtime": os.environ.get("RAILWAY_ENVIRONMENT")
        or os.environ.get("VERCEL_ENV")
        or ("serverless" if is_serverless_runtime() else "persistent"),
    }


@app.get("/", tags=["Root"])
def root_check():
    return {
        "message": "Intune Attendance Portal API is running",
        "docs": "/docs",
        "health": "/api/health",
    }


app.include_router(api_router)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
