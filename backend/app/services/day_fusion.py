"""
Fuse Entra sign-in swipes with Teams presence for a single user/day.

- Effective in/out = min/max of Entra first/last and Teams first/last active
- Office hours = Entra IP carry-forward segments inside that window
- Remote hours = max(0, total − office)
- Status / WFO vs WFH still decided by any-office-IP (caller uses is_office)
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from app.utils.helpers import ist_now, ist_today


@dataclass
class FusionResult:
    entra_in_time: Optional[str]
    entra_out_time: Optional[str]
    in_time: Optional[str]
    out_time: Optional[str]
    latest_pulse: Optional[str]
    active_time: float
    office_hours: float
    remote_hours: float
    is_office: bool
    location_name: str


def _parse_hms(t: str) -> Optional[datetime]:
    if not t:
        return None
    s = str(t).strip()
    for fmt in ("%H:%M:%S", "%H:%M"):
        try:
            return datetime.strptime(s[:8] if fmt == "%H:%M:%S" else s[:5], fmt)
        except ValueError:
            continue
    return None


def _parse_display(t: str) -> Optional[datetime]:
    if not t:
        return None
    s = str(t).strip()
    # "9:02 AM" / "09:02:00 AM" / "09:02 AM"
    for fmt in ("%I:%M:%S %p", "%I:%M %p", "%H:%M:%S", "%H:%M"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def _fmt_display(dt: datetime) -> str:
    return dt.strftime("%I:%M %p")


def _combine(day: date, clock: datetime) -> datetime:
    return datetime.combine(day, clock.time())


def fuse_day_telemetry(
    day_str: str,
    swipes: List[Dict[str, Any]],
    presence: Optional[Dict[str, Any]] = None,
    shift_rules: Optional[dict] = None,
    *,
    is_ongoing: Optional[bool] = None,
) -> FusionResult:
    """
    Compute presence-corrected in/out and office/remote hours.

    presence keys (optional): first_active_at, last_active_at, last_sampled_at (display or HH:MM:SS)
    """
    from app.utils.swipes import resolve_swipes_location, swipe_times
    from app.services.attendance import resolve_ip_location

    shift_rules = shift_rules or {}
    half = float(shift_rules.get("half_day_hours") if shift_rules.get("half_day_hours") is not None else 4.0)
    lunch = float(
        shift_rules.get("auto_lunch_deduction_hours")
        if shift_rules.get("auto_lunch_deduction_hours") is not None
        else 0.75
    )

    day = datetime.strptime(day_str, "%Y-%m-%d").date()
    if is_ongoing is None:
        is_ongoing = day_str == ist_today()

    is_off, loc_name, _primary = resolve_swipes_location(swipes or [])
    times = swipe_times(swipes or [])

    entra_first: Optional[datetime] = None
    entra_last: Optional[datetime] = None
    if times:
        t0 = _parse_hms(times[0])
        t1 = _parse_hms(times[-1])
        if t0:
            entra_first = _combine(day, t0)
        if t1:
            entra_last = _combine(day, t1)

    teams_first: Optional[datetime] = None
    teams_last: Optional[datetime] = None
    if presence:
        for key, dest in (("first_active_at", "first"), ("last_active_at", "last")):
            raw = presence.get(key)
            clock = _parse_display(raw) if raw else None
            if not clock and presence.get("last_sampled_at") and key == "last_active_at":
                # fallback: last sample timestamp
                ls = str(presence.get("last_sampled_at") or "")
                if len(ls) >= 19:
                    try:
                        teams_last = datetime.strptime(ls[:19], "%Y-%m-%d %H:%M:%S")
                    except ValueError:
                        pass
            if clock:
                if dest == "first":
                    teams_first = _combine(day, clock)
                else:
                    teams_last = _combine(day, clock)

    candidates_in = [t for t in (entra_first, teams_first) if t]
    candidates_out = [t for t in (entra_last, teams_last) if t]

    if not candidates_in and not candidates_out:
        return FusionResult(
            entra_in_time=None,
            entra_out_time=None,
            in_time=None,
            out_time=None,
            latest_pulse=None,
            active_time=0.0,
            office_hours=0.0,
            remote_hours=0.0,
            is_office=bool(is_off),
            location_name=loc_name if is_off else "Remote",
        )

    eff_in = min(candidates_in) if candidates_in else min(candidates_out)
    eff_out = max(candidates_out) if candidates_out else max(candidates_in)
    if eff_out < eff_in:
        eff_out = eff_in

    # For ongoing day, extend out to now if still past last signal
    if is_ongoing:
        now = ist_now()
        if now.date() == day and now > eff_out:
            # only extend if Teams still looks active OR we have no closed out yet
            last_active = None
            if presence and presence.get("last_is_active") is not None:
                last_active = int(presence.get("last_is_active") or 0) == 1
            if last_active or teams_last:
                if last_active:
                    eff_out = max(eff_out, now.replace(tzinfo=None) if now.tzinfo else now)

    gross = max(0.0, (eff_out - eff_in).total_seconds() / 3600.0)
    if is_ongoing:
        total = round(gross, 1)
        out_display = None
    else:
        total = max(0.0, round(gross - lunch, 1)) if gross >= half else round(gross, 1)
        out_display = _fmt_display(eff_out)

    # Office hours: IP carry-forward along swipe timeline inside [eff_in, eff_out]
    office_secs = 0.0
    points: List[Tuple[datetime, bool]] = []
    for s in swipes or []:
        t_raw = s.get("time") or ""
        clock = _parse_hms(t_raw)
        if not clock:
            continue
        dt = _combine(day, clock)
        ip = (s.get("ip") or "").strip()
        try:
            off, _ = resolve_ip_location(ip) if ip else (False, "Remote")
        except Exception:
            off = False
        points.append((dt, bool(off)))
    points.sort(key=lambda x: x[0])

    # Clip window
    win_start, win_end = eff_in, eff_out
    if points:
        # Carry location from last swipe at/before win_start
        loc_office = False
        idx = 0
        while idx < len(points) and points[idx][0] <= win_start:
            loc_office = points[idx][1]
            idx += 1
        cursor = win_start
        while idx < len(points) and points[idx][0] < win_end:
            nxt, nxt_off = points[idx]
            if loc_office and nxt > cursor:
                office_secs += (nxt - cursor).total_seconds()
            cursor = nxt
            loc_office = nxt_off
            idx += 1
        if loc_office and win_end > cursor:
            office_secs += (win_end - cursor).total_seconds()
    # else: no swipes → office 0 (Teams-only window is remote via subtraction)

    office_hrs_gross = max(0.0, office_secs / 3600.0)
    # Scale office hours proportionally when lunch is deducted from total (past days)
    if not is_ongoing and gross > 0 and total < gross:
        office_hrs = round(office_hrs_gross * (total / gross), 1)
    else:
        office_hrs = round(office_hrs_gross, 1)
    office_hrs = min(office_hrs, total)
    remote_hrs = round(max(0.0, total - office_hrs), 1)

    return FusionResult(
        entra_in_time=_fmt_display(entra_first) if entra_first else None,
        entra_out_time=_fmt_display(entra_last) if entra_last else None,
        in_time=_fmt_display(eff_in),
        out_time=out_display,
        latest_pulse=_fmt_display(eff_out),
        active_time=total,
        office_hours=office_hrs,
        remote_hours=remote_hrs,
        is_office=bool(is_off),
        location_name=loc_name if is_off else "Remote",
    )
