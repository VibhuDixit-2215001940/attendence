import json
import sqlite3
import sys
from pathlib import Path

db = Path(__file__).resolve().parents[1] / "backend" / "data" / "attendance.db"
day = sys.argv[1] if len(sys.argv) > 1 else "2026-11-18"
c = sqlite3.connect(str(db))
rows = c.execute("SELECT COUNT(*) FROM sign_in_logs WHERE date=?", (day,)).fetchone()[0]
mx = None
total_swipes = 0
for (sw,) in c.execute("SELECT swipes FROM sign_in_logs WHERE date=?", (day,)):
    try:
        arr = json.loads(sw or "[]")
    except Exception:
        continue
    for s in arr:
        if not isinstance(s, dict):
            continue
        total_swipes += 1
        t = s.get("time")
        if t and (mx is None or t > mx):
            mx = t
print(f"date={day} rows={rows} swipe_events={total_swipes} latest_time={mx}")
