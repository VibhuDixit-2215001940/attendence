import os
from typing import List

# Automatically load backend/.env if present
env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env")
if os.path.exists(env_path):
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip())
    except Exception:
        pass

class Settings:
    PROJECT_NAME: str = "Attendance"
    API_V1_STR: str = "/api"
    
    # Work Shift Rules
    SHIFT_START: str = os.getenv("SHIFT_START", "09:30:00")
    LATE_GRACE_MINUTES: int = int(os.getenv("LATE_GRACE_MINUTES", "15"))  # Arrival after 09:45 is Late
    FULL_DAY_MIN_HOURS: float = float(os.getenv("FULL_DAY_MIN_HOURS", "8.0"))
    HALF_DAY_MIN_HOURS: float = float(os.getenv("HALF_DAY_MIN_HOURS", "4.0"))
    AUTO_LUNCH_DEDUCTION_HOURS: float = float(os.getenv("AUTO_LUNCH_DEDUCTION_HOURS", "0.75")) # 45 mins deduction if > 5 hrs
    
    # Office Network Identification
    # Fully dynamic: All corporate office IPs and subnets are managed exclusively 
    # through the SQLite database (location_shift_mapping table) and configured via 
    # the portal UI "Shift Rules & Attendance Thresholds" modal.
    OFFICE_IP_PREFIXES: List[str] = []
    
    # Microsoft Graph API (Optional for direct connection)
    AZURE_TENANT_ID: str = os.getenv("AZURE_TENANT_ID", "")
    AZURE_CLIENT_ID: str = os.getenv("AZURE_CLIENT_ID", "")
    AZURE_CLIENT_SECRET: str = os.getenv("AZURE_CLIENT_SECRET", "")

    # Optional shared secret for /api/cron/* endpoints.
    # If empty, cron routes stay open (dev). Set in production.
    CRON_SECRET: str = os.getenv("CRON_SECRET", "")

    # Background crawler (6-min Graph sync + IST midnight settlement).
    # Forced OFF on Vercel/Lambda. On Railway/Docker set ENABLE_CRAWLER=1 (default).
    ENABLE_CRAWLER: bool = os.getenv("ENABLE_CRAWLER", "1").strip().lower() not in (
        "0",
        "false",
        "no",
        "off",
    )

    # Teams Presence (Graph v1.0) — parallel to Entra sign-in logs from 2026-11-19+
    ENABLE_TEAMS_PRESENCE: bool = os.getenv("ENABLE_TEAMS_PRESENCE", "1").strip().lower() not in (
        "0",
        "false",
        "no",
        "off",
    )
    TEAMS_PRESENCE_INTERVAL_SECONDS: int = int(os.getenv("TEAMS_PRESENCE_INTERVAL_SECONDS", "120"))
    # How long to keep per-user/day presence rows (aggregates + transitions JSON). Clamp 7–90.
    TEAMS_PRESENCE_RETENTION_DAYS: int = max(
        7,
        min(90, int(os.getenv("TEAMS_PRESENCE_RETENTION_DAYS", "30"))),
    )
    # Fuse Teams first/last into calendar in/out + office/remote hours split
    ENABLE_PRESENCE_HOUR_FUSION: bool = os.getenv("ENABLE_PRESENCE_HOUR_FUSION", "1").strip().lower() not in (
        "0",
        "false",
        "no",
        "off",
    )

settings = Settings()


def is_serverless_runtime() -> bool:
    return (
        os.environ.get("VERCEL") == "1"
        or os.environ.get("AWS_LAMBDA_FUNCTION_NAME") is not None
        or os.environ.get("VERCEL_ENV") is not None
    )


def crawler_should_run() -> bool:
    """Only long-lived hosts should run the in-process crawler loop."""
    if is_serverless_runtime():
        return False
    return settings.ENABLE_CRAWLER
