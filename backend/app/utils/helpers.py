from datetime import datetime, date, timedelta
from typing import Optional, List, Any, Tuple

# India Standard Time = UTC+05:30 (no DST). Attendance "today/yesterday" must use IST,
# not the host timezone (Vercel/Railway/GitHub runners are usually UTC).
IST_OFFSET = timedelta(hours=5, minutes=30)


def ist_now() -> datetime:
    """Current wall-clock time in IST (naive datetime, IST wall time)."""
    return datetime.utcnow() + IST_OFFSET


def ist_today() -> str:
    """Current IST calendar date as YYYY-MM-DD."""
    return ist_now().strftime("%Y-%m-%d")


def ist_yesterday() -> str:
    """Previous IST calendar date as YYYY-MM-DD."""
    return (ist_now() - timedelta(days=1)).strftime("%Y-%m-%d")


def parse_date_safe(date_str: Optional[str], default: Optional[str] = None) -> date:
    """Safely parse YYYY-MM-DD string into a datetime.date object. Defaults to today or Nov 11 baseline."""
    today_str = ist_today()
    target = date_str or default or today_str
    try:
        parsed = datetime.strptime(target, "%Y-%m-%d").date()
        if parsed < date(2026, 11, 11):
            return date(2026, 11, 11)
        return parsed
    except (ValueError, TypeError):
        return ist_now().date()

def get_month_date_range(target_date_str: str) -> Tuple[str, str]:
    """Given any date in YYYY-MM-DD, returns (first_day_of_month, last_day_of_month)."""
    d = parse_date_safe(target_date_str)
    start_date = d.replace(day=1)
    # Next month first day minus 1 day
    if d.month == 12:
        end_date = date(d.year, 12, 31)
    else:
        next_month = date(d.year, d.month + 1, 1)
        end_date = next_month - timedelta(days=1)
    return start_date.strftime("%Y-%m-%d"), end_date.strftime("%Y-%m-%d")

def paginate_list(items: List[Any], page: int = 1, limit: int = 25) -> Tuple[List[Any], int, int]:
    """
    Slices a list for pagination.
    Returns (page_items, total_count, total_pages)
    """
    total = len(items)
    if limit <= 0:
        return items, total, 1
    total_pages = max(1, (total + limit - 1) // limit)
    start_idx = (page - 1) * limit
    return items[start_idx : start_idx + limit], total, total_pages

def format_hours_mins(total_hours: float) -> str:
    """Formats 8.5 float into '8h 30m'."""
    hrs = int(total_hours)
    mins = int(round((total_hours - hrs) * 60))
    return f"{hrs}h {mins:02d}m"
