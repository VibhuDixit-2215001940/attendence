"""
Rich swipe helpers for production attendance telemetry.

Canonical swipe shape stored in sign_in_logs.swipes JSON:
  [{
    "time": "09:30:00",
    "ip": "14.143.27.210",
    "app": "Microsoft Teams",
    "device_os": "Windows 11",
    "is_compliant": true,
    "is_managed": true,
    "device_id": "optional-graph-device-id-or-serial"
  }, ...]

Legacy shape (still accepted on read):
  ["09:30:00", "18:45:00"]  — IP taken from the day-level ip_address column.
  {"time","ip","app"} without device fields → trust treated as unverified.
"""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple


def _clean_time(raw: str) -> Optional[str]:
    if not raw:
        return None
    s = str(raw).strip()
    for fmt in ("%H:%M:%S", "%H:%M", "%I:%M:%S %p", "%I:%M %p"):
        try:
            return datetime.strptime(s, fmt).strftime("%H:%M:%S")
        except ValueError:
            continue
    if len(s) >= 8 and s[2] == ":" and s[5] == ":":
        return s[:8]
    return None


def _coerce_optional_bool(val: Any) -> Optional[bool]:
    if val is None:
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    s = str(val).strip().lower()
    if s in ("", "null", "none", "unknown"):
        return None
    if s in ("1", "true", "yes", "y"):
        return True
    if s in ("0", "false", "no", "n"):
        return False
    return None


def _device_richness(s: Dict[str, Any]) -> int:
    """Higher = more Graph deviceDetail present (prefer on merge)."""
    score = 0
    if (s.get("device_os") or "").strip():
        score += 1
    if s.get("is_compliant") is not None:
        score += 2
    if s.get("is_managed") is not None:
        score += 2
    if (s.get("device_id") or "").strip():
        score += 2
    # Prefer pulses that already carry a historical owner snapshot
    if (s.get("device_owner_upn") or "").strip():
        score += 3
    return score


def normalize_swipe(
    item: Any,
    fallback_ip: Optional[str] = None,
    fallback_app: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Normalize legacy string or rich dict into canonical swipe (incl. optional device fields)."""
    if item is None:
        return None

    if isinstance(item, str):
        t = _clean_time(item)
        if not t:
            return None
        return {
            "time": t,
            "ip": (fallback_ip or "").strip(),
            "app": (fallback_app or "Microsoft 365").strip() or "Microsoft 365",
        }

    if isinstance(item, dict):
        t = _clean_time(item.get("time") or item.get("created_time") or "")
        if not t:
            return None
        ip = (item.get("ip") or item.get("ip_address") or fallback_ip or "").strip()
        app = (
            item.get("app")
            or item.get("app_display_name")
            or fallback_app
            or "Microsoft 365"
        )
        out: Dict[str, Any] = {
            "time": t,
            "ip": ip,
            "app": str(app).strip() or "Microsoft 365",
        }
        os_name = item.get("device_os") or item.get("operating_system") or item.get("operatingSystem")
        if os_name is not None and str(os_name).strip():
            out["device_os"] = str(os_name).strip()

        c_raw = item["is_compliant"] if "is_compliant" in item else item.get("isCompliant", "__missing__")
        if c_raw != "__missing__":
            c = _coerce_optional_bool(c_raw)
            if c is not None:
                out["is_compliant"] = c

        m_raw = item["is_managed"] if "is_managed" in item else item.get("isManaged", "__missing__")
        if m_raw != "__missing__":
            m = _coerce_optional_bool(m_raw)
            if m is not None:
                out["is_managed"] = m

        did = item.get("device_id") or item.get("deviceId") or item.get("device_detail_id")
        if did is not None and str(did).strip():
            out["device_id"] = str(did).strip()
        owner = item.get("device_owner_upn") or item.get("deviceOwnerUpn")
        if owner is not None and str(owner).strip():
            out["device_owner_upn"] = str(owner).strip().lower()
        owner_label = item.get("device_owner_label") or item.get("deviceOwnerLabel")
        if owner_label is not None and str(owner_label).strip():
            out["device_owner_label"] = str(owner_label).strip()
        return out

    return None


def parse_swipes(
    raw: Any,
    fallback_ip: Optional[str] = None,
    fallback_app: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Parse DB JSON (string or list) into sorted canonical swipe list."""
    if raw is None:
        data = []
    elif isinstance(raw, str):
        try:
            data = json.loads(raw or "[]")
        except Exception:
            data = []
    elif isinstance(raw, list):
        data = raw
    else:
        data = []

    out: List[Dict[str, Any]] = []
    seen_times = set()
    for item in data:
        swipe = normalize_swipe(item, fallback_ip=fallback_ip, fallback_app=fallback_app)
        if not swipe:
            continue
        if swipe["time"] in seen_times:
            continue
        seen_times.add(swipe["time"])
        out.append(swipe)

    out.sort(key=lambda s: s["time"])
    return out


def serialize_swipes(swipes: List[Dict[str, Any]]) -> str:
    return json.dumps(swipes or [], ensure_ascii=False)


def _is_office_ip(ip: str) -> bool:
    if not ip:
        return False
    try:
        from app.services.attendance import is_office_ip
        return bool(is_office_ip(ip))
    except Exception:
        return False


def merge_swipe_lists(
    existing: List[Dict[str, Any]],
    incoming: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Merge swipe lists keyed by time.
    On conflict: prefer corporate office IP; else richer device metadata; else non-empty IP / app.
    """
    by_time: Dict[str, Dict[str, Any]] = {}

    def _prefer(a: Dict[str, Any], b: Dict[str, Any]) -> Dict[str, Any]:
        a_off = _is_office_ip(a.get("ip") or "")
        b_off = _is_office_ip(b.get("ip") or "")
        if a_off and not b_off:
            base, other = a, b
        elif b_off and not a_off:
            base, other = b, a
        elif (b.get("ip") or "") and not (a.get("ip") or ""):
            base, other = b, a
        elif (a.get("ip") or "") and not (b.get("ip") or ""):
            base, other = a, b
        elif _device_richness(b) > _device_richness(a):
            base, other = b, a
        else:
            base, other = a, b

        merged = dict(base)
        # Fill gaps from the other pulse
        for k in ("ip", "app", "device_os", "device_id", "device_owner_upn", "device_owner_label"):
            if not (merged.get(k) or "") and (other.get(k) or ""):
                merged[k] = other[k]
        for k in ("is_compliant", "is_managed"):
            if merged.get(k) is None and other.get(k) is not None:
                merged[k] = other[k]
        a_app = merged.get("app") or ""
        b_app = other.get("app") or ""
        if b_app and (not a_app or a_app == "Microsoft 365") and b_app != "Microsoft 365":
            merged["app"] = b_app
        return merged

    for s in existing or []:
        if s and s.get("time"):
            by_time[s["time"]] = s
    for s in incoming or []:
        if not s or not s.get("time"):
            continue
        t = s["time"]
        if t in by_time:
            by_time[t] = _prefer(by_time[t], s)
        else:
            by_time[t] = s

    return [by_time[k] for k in sorted(by_time.keys())]


def pick_primary_anchor_ip(swipes: List[Dict[str, Any]]) -> Optional[str]:
    """
    Production rule: if ANY corporate office IP appears during the day,
    that verified office IP is the primary location anchor.
    Otherwise use the most frequent non-empty IP (then first chronologically).
    """
    if not swipes:
        return None

    office_ips: List[str] = []
    for s in swipes:
        ip = (s.get("ip") or "").strip()
        if ip and _is_office_ip(ip):
            office_ips.append(ip)
    if office_ips:
        return office_ips[0]

    counts: Dict[str, int] = {}
    for s in swipes:
        ip = (s.get("ip") or "").strip()
        if ip:
            counts[ip] = counts.get(ip, 0) + 1
    if not counts:
        return None
    best = max(counts.values())
    candidates = {ip for ip, c in counts.items() if c == best}
    for s in swipes:
        ip = (s.get("ip") or "").strip()
        if ip in candidates:
            return ip
    return next(iter(counts))


def resolve_swipes_location(swipes: List[Dict[str, Any]]) -> Tuple[bool, str, Optional[str]]:
    """Returns (is_office, location_name, primary_ip) using office-priority over all pulses."""
    primary = pick_primary_anchor_ip(swipes)
    if not primary:
        return False, "Remote", None
    try:
        from app.services.attendance import resolve_ip_location
        is_off, loc = resolve_ip_location(primary)
        return is_off, loc, primary
    except Exception:
        return False, "Remote", primary


def swipe_times(swipes: List[Dict[str, Any]]) -> List[str]:
    return [s["time"] for s in swipes if s.get("time")]


def format_swipe_display(swipe: Dict[str, Any]) -> Dict[str, Any]:
    """API/UI friendly swipe with 12h clock + office flag + device fields."""
    time_24 = swipe.get("time") or ""
    display_time = time_24
    try:
        display_time = datetime.strptime(time_24, "%H:%M:%S").strftime("%I:%M:%S %p")
    except Exception:
        pass
    ip = (swipe.get("ip") or "").strip()
    is_off = _is_office_ip(ip) if ip else False
    loc = "Remote"
    if ip:
        try:
            from app.services.attendance import resolve_ip_location
            is_off, loc = resolve_ip_location(ip)
        except Exception:
            pass
    out: Dict[str, Any] = {
        "time": display_time,
        "time_24": time_24,
        "ip": ip or None,
        "app": swipe.get("app") or "Microsoft 365",
        "is_office": is_off,
        "location": loc if is_off else "Remote",
    }
    if swipe.get("device_os"):
        out["device_os"] = swipe.get("device_os")
    if "is_compliant" in swipe:
        out["is_compliant"] = swipe.get("is_compliant")
    if "is_managed" in swipe:
        out["is_managed"] = swipe.get("is_managed")
    if swipe.get("device_id"):
        out["device_id"] = swipe.get("device_id")
    if swipe.get("device_owner_upn"):
        out["device_owner_upn"] = swipe.get("device_owner_upn")
    if swipe.get("device_owner_label"):
        out["device_owner_label"] = swipe.get("device_owner_label")
    return out


def format_swipes_for_api(swipes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [format_swipe_display(s) for s in swipes]


def upgrade_legacy_swipes_json(raw_swipes: str, day_ip: Optional[str] = None) -> List[Dict[str, Any]]:
    """Convert legacy time-only JSON into rich objects. Optional day_ip only for one-time migrations."""
    return parse_swipes(raw_swipes, fallback_ip=day_ip or "")
