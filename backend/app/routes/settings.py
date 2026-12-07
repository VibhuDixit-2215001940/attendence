from typing import Optional, List, Union
from pydantic import BaseModel, Field
from fastapi import APIRouter, Query, HTTPException
from app.database import sql_db

router = APIRouter(tags=["Settings & Policies"])


class SettingsUpdate(BaseModel):
    location: Optional[str] = Field(
        default=None,
        description="Office location key in location_shift_mapping (e.g. Mumbai, Bangalore).",
    )
    shift_start: Optional[str] = None
    shift_end: Optional[str] = None
    late_grace_minutes: Optional[int] = None
    full_day_hours: Optional[float] = None
    half_day_hours: Optional[float] = None
    office_ips: Optional[Union[List[str], str]] = None


def _sorted_locations(rules_map: dict, include_default: bool = False) -> List[str]:
    locs = list(rules_map.keys())
    # Real offices only in UI — "Default" is a backend fallback row
    primary = sorted([l for l in locs if l != "Default"], key=lambda s: s.lower())
    if include_default and "Default" in locs:
        primary.append("Default")
    return primary


@router.get("/settings")
def get_settings(location: Optional[str] = Query(None, description="Optional office location")):
    """
    Location-aware shift rules.
    - Without ?location= → all locations + default selected rules (for settings UI).
    - With ?location=X → single location rules (backward compatible shape + location key).
    """
    rules_map = sql_db.get_all_shift_rules_map() or {}
    locations = _sorted_locations(rules_map, include_default=False)

    if location:
        loc = location.strip()
        if loc.lower() == "default":
            raise HTTPException(status_code=400, detail="Default is a backend fallback and is not editable from the UI.")
        rules = rules_map.get(loc) or sql_db.get_shift_rules(loc)
        return {
            "location": loc,
            "locations": locations,
            **{k: v for k, v in (rules or {}).items() if k != "location"},
            "office_ips": (rules or {}).get("office_ips") or [],
        }

    # Full catalog for the settings modal (excludes Default)
    by_location = {}
    for loc in locations:
        r = rules_map.get(loc) or {}
        by_location[loc] = {
            "location": loc,
            "shift_start": r.get("shift_start") or "09:30:00",
            "shift_end": r.get("shift_end") or "18:30:00",
            "late_grace_minutes": r.get("late_grace_minutes") if r.get("late_grace_minutes") is not None else 15,
            "full_day_hours": r.get("full_day_hours") if r.get("full_day_hours") is not None else 8.0,
            "half_day_hours": r.get("half_day_hours") if r.get("half_day_hours") is not None else 4.0,
            "office_ips": r.get("office_ips") or [],
            "corporate_office_ips": r.get("corporate_office_ips") or "",
        }

    preferred = locations[0] if locations else "Mumbai"
    selected = by_location.get(preferred) or sql_db.get_shift_rules(preferred)

    return {
        "locations": locations,
        "selected_location": preferred,
        "by_location": by_location,
        # Flat fields = currently selected location (keeps older clients working)
        "location": preferred,
        "shift_start": selected.get("shift_start"),
        "shift_end": selected.get("shift_end"),
        "late_grace_minutes": selected.get("late_grace_minutes"),
        "full_day_hours": selected.get("full_day_hours"),
        "half_day_hours": selected.get("half_day_hours"),
        "office_ips": selected.get("office_ips") or [],
    }


@router.post("/settings")
def update_settings(payload: SettingsUpdate):
    loc = (payload.location or "").strip()
    if not loc:
        # Prefer an explicit location; fall back only if client is legacy
        rules_map = sql_db.get_all_shift_rules_map() or {}
        locs = _sorted_locations(rules_map, include_default=False)
        loc = locs[0] if locs else "Mumbai"

    if loc.lower() == "default":
        raise HTTPException(
            status_code=400,
            detail="Cannot create or edit the Default fallback row from the UI.",
        )

    update_data = {}
    if payload.shift_start is not None:
        update_data["shift_start"] = payload.shift_start
    if payload.shift_end is not None:
        update_data["shift_end"] = payload.shift_end
    if payload.late_grace_minutes is not None:
        update_data["late_grace_minutes"] = payload.late_grace_minutes
    if payload.full_day_hours is not None:
        update_data["full_day_hours"] = payload.full_day_hours
    if payload.half_day_hours is not None:
        update_data["half_day_hours"] = payload.half_day_hours
    if payload.office_ips is not None:
        update_data["office_ips"] = payload.office_ips

    if not update_data:
        raise HTTPException(status_code=400, detail="No settings fields provided to update.")

    updated = sql_db.update_shift_rules(update_data, location=loc)
    return {
        "message": f"Shift rules updated for office location '{loc}'.",
        "location": loc,
        "settings": {
            "location": loc,
            **(updated or {}),
        },
    }


@router.post("/reset-demo")
def reset_to_demo_data():
    sql_db.reset_to_demo_sql()
    return {
        "message": "Demo data refreshed in SQL database successfully.",
        "total_employees": len(sql_db.get_employees()),
        "total_logs": sql_db.count_logs(),
    }
