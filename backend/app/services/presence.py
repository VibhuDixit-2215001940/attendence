"""Teams presence helpers (Microsoft Graph v1.0 Presence API).

Production policy: Graph returns many statuses (InACall, Presenting, …).
We collapse everything to a binary signal at ingest time:
  Active   = working / green-or-busy presence
  Inactive = Away / Offline / Unknown / etc.

Raw Graph strings are never persisted — only is_active 0/1.
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional, Set

# Treat these as "working / green-or-busy" for first-active + active minutes.
ACTIVE_AVAILABILITY: Set[str] = {
    "Available",
    "Busy",
    "DoNotDisturb",
    "InACall",
    "InAMeeting",
    "Presenting",
    "Focusing",
}

ACTIVE_ACTIVITY: Set[str] = {
    "Available",
    "Busy",
    "DoNotDisturb",
    "InACall",
    "InAConferenceCall",
    "InAMeeting",
    "Presenting",
    "Focusing",
    "UrgentInterruptionsOnly",
}

STATUS_ACTIVE = "Active"
STATUS_INACTIVE = "Inactive"


def is_teams_active(availability: Optional[str], activity: Optional[str] = None) -> bool:
    av = (availability or "").strip()
    act = (activity or "").strip()
    if av in ACTIVE_AVAILABILITY:
        return True
    if act in ACTIVE_ACTIVITY:
        return True
    return False


def binary_status(is_active: bool) -> str:
    return STATUS_ACTIVE if is_active else STATUS_INACTIVE


def format_ist_display(dt: datetime) -> str:
    return dt.strftime("%I:%M %p").lstrip("0")


def parse_sample_ts(ts: str) -> Optional[datetime]:
    if not ts:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(ts.strip()[:19], fmt)
        except ValueError:
            continue
    return None


def minutes_between(prev: datetime, cur: datetime, cap_minutes: int = 5) -> float:
    """Credit gap between two active samples, capped so a missed poll doesn't inflate hours."""
    delta = (cur - prev).total_seconds() / 60.0
    if delta <= 0:
        return 0.0
    return min(delta, float(cap_minutes))
