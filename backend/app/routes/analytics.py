from typing import Optional
from fastapi import APIRouter, Query
from app.models import AnalyticsCharts
from app.database import sql_db
from app.services.analytics import generate_analytics_charts
from app.utils.helpers import ist_today

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/charts", response_model=AnalyticsCharts)
def get_analytics(date_str: Optional[str] = Query(None, alias="date")):
    """Fast calendar-based charts — no full-tenant swipe flatten."""
    target_date = date_str or ist_today()
    rules = sql_db.get_shift_rules()
    # Pass None employees → generator counts users once inside the same session as calendar load
    return generate_analytics_charts(target_date, employees=None, logs=None, shift_rules=rules)
