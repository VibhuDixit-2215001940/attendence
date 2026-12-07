"""One-shot live sync to verify Graph → DB writes (same path as crawler/cron)."""
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.config import settings
from app.database import sql_db
from app.services.graph import graph_client
from app.utils.helpers import ist_now, ist_today


def main():
    print(f"IST now={ist_now()} today={ist_today()}", flush=True)
    print(
        f"Azure configured={bool(settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET)}",
        flush=True,
    )
    if not (settings.AZURE_TENANT_ID and settings.AZURE_CLIENT_ID and settings.AZURE_CLIENT_SECRET):
        print("ERROR: Azure credentials missing", flush=True)
        sys.exit(1)

    print("Fetching last 45m Graph pulses...", flush=True)
    logs = graph_client.fetch_smart_attendance_logs(since_minutes=45)
    print(f"Pulses fetched: {len(logs)}", flush=True)
    updated = 0
    if logs:
        updated = sql_db.save_live_sign_in_logs(logs, replace_demo=False)
    print(f"Employee-days updated: {updated}", flush=True)

    # Spot-check today's latest swipe time
    import json
    from app.database import SignInLogModel

    session = sql_db.get_session()
    try:
        day = ist_today()
        rows = session.query(SignInLogModel).filter_by(date=day).all()
        mx = None
        swipe_n = 0
        for r in rows:
            try:
                arr = json.loads(r.swipes or "[]")
            except Exception:
                continue
            for s in arr:
                if isinstance(s, dict) and s.get("time"):
                    swipe_n += 1
                    if mx is None or s["time"] > mx:
                        mx = s["time"]
        print(f"DB today={day} rows={len(rows)} swipes={swipe_n} latest={mx}", flush=True)
    finally:
        session.close()


if __name__ == "__main__":
    main()
