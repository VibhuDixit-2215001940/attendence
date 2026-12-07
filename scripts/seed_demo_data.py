"""
Flush the local attendance SQLite DB and seed demo employees + attendance history.

Usage (from repo root):
  python scripts/seed_demo_data.py
"""

from __future__ import annotations

import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND = os.path.join(ROOT, "backend")
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

os.chdir(BACKEND)


def main() -> int:
    from app.database import sql_db, DB_PATH, engine
    from app.services.demo_seed import DEMO_AUTH_HINTS

    print(f"[Seed] Database: {DB_PATH}", flush=True)
    result = sql_db.reset_to_demo_sql()
    print(
        f"[Seed] Done — {result['employees']} employees, "
        f"{result['swipe_days_written']} user-days with swipes "
        f"across {result['days']} calendar days.",
        flush=True,
    )
    print("[Seed] Demo logins (not shown in the UI):", flush=True)
    for hint in DEMO_AUTH_HINTS:
        print(f"  - {hint['role']}: {hint['email']} / {hint['password']}", flush=True)
    # Keep connection pool healthy after bulk writes
    engine.dispose()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
