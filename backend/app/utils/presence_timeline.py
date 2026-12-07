"""
Teams presence day timeline — same idea as sign_in_logs.swipes.

Canonical shape on teams_presence_daily.transitions JSON:
  [{"time": "09:02:00", "active": 1}, {"time": "09:45:00", "active": 0}, ...]

Only Active↔Inactive flips (plus first poll of the day) are appended — not every 2-min poll.
"""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Dict, List, Optional


def _clean_time(raw: str) -> Optional[str]:
    if not raw:
        return None
    s = str(raw).strip()
    # Full IST datetime → take clock part
    if len(s) >= 19 and s[10] in (" ", "T"):
        s = s[11:19]
    for fmt in ("%H:%M:%S", "%H:%M", "%I:%M:%S %p", "%I:%M %p"):
        try:
            return datetime.strptime(s, fmt).strftime("%H:%M:%S")
        except ValueError:
            continue
    if len(s) >= 8 and s[2] == ":" and s[5] == ":":
        return s[:8]
    return None


def parse_transitions(raw: Any) -> List[Dict[str, Any]]:
    if raw is None:
        data = []
    elif isinstance(raw, str):
        try:
            data = json.loads(raw or "[]")
        except json.JSONDecodeError:
            data = []
    elif isinstance(raw, list):
        data = raw
    else:
        data = []

    out: List[Dict[str, Any]] = []
    for item in data:
        if not isinstance(item, dict):
            continue
        t = _clean_time(item.get("time") or item.get("sampled_at") or "")
        if not t:
            continue
        active = item.get("active")
        if active is None:
            active = item.get("is_active")
        out.append({"time": t, "active": 1 if active else 0})
    return out


def serialize_transitions(transitions: List[Dict[str, Any]]) -> str:
    return json.dumps(transitions or [], ensure_ascii=False)


def append_transition(
    existing: List[Dict[str, Any]],
    sampled_at: str,
    is_active: bool,
) -> List[Dict[str, Any]]:
    """Append a flip (or first pulse). No-op if same status as last entry."""
    t = _clean_time(sampled_at)
    if not t:
        return existing
    active = 1 if is_active else 0
    if existing and int(existing[-1].get("active") or 0) == active:
        return existing
    return existing + [{"time": t, "active": active}]
