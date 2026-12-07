from fastapi import APIRouter
from app.routes.auth import router as auth_router
from app.routes.attendance import router as attendance_router
from app.routes.analytics import router as analytics_router
from app.routes.logs import router as logs_router
from app.routes.employees import router as employees_router
from app.routes.settings import router as settings_router
from app.routes.sync import router as sync_router
from app.routes.cron import router as cron_router

api_router = APIRouter(prefix="/api")

api_router.include_router(auth_router)
api_router.include_router(attendance_router)
api_router.include_router(analytics_router)
api_router.include_router(logs_router)
api_router.include_router(employees_router)
api_router.include_router(settings_router)
api_router.include_router(sync_router)
api_router.include_router(cron_router)

__all__ = ["api_router"]
