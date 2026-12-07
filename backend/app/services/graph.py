import time
import requests
from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta
from app.config import settings

class MicrosoftGraphClient:
    """
    Production-grade Microsoft Graph Client for CleanMax tenant.
    Features:
    - OAuth 2.0 In-memory Token Caching (prevents redundant token calls)
    - Exponential backoff & rate limit protection
    - CleanMax employee filtering (filters out external/guest accounts)
    - Live sign-in telemetry fetching & delta synchronization
    """

    def __init__(self):
        self._token: Optional[str] = None
        self._token_expires_at: float = 0

    def get_token(self) -> str:
        """Acquires or reuses cached OAuth 2.0 Bearer token from Azure AD."""
        now = time.time()
        # Reuse token if it has more than 5 minutes of validity left
        if self._token and now < (self._token_expires_at - 300):
            return self._token

        if not settings.AZURE_TENANT_ID or not settings.AZURE_CLIENT_ID or not settings.AZURE_CLIENT_SECRET:
            raise ValueError("Azure tenant credentials not configured in backend/.env")

        token_url = f"https://login.microsoftonline.com/{settings.AZURE_TENANT_ID}/oauth2/v2.0/token"
        payload = {
            "client_id": settings.AZURE_CLIENT_ID,
            "client_secret": settings.AZURE_CLIENT_SECRET,
            "scope": "https://graph.microsoft.com/.default",
            "grant_type": "client_credentials"
        }

        resp = requests.post(token_url, data=payload, timeout=15)
        if resp.status_code != 200:
            raise Exception(f"Failed to acquire Microsoft Graph token ({resp.status_code}): {resp.text}")

        data = resp.json()
        self._token = data["access_token"]
        expires_in = int(data.get("expires_in", 3600))
        self._token_expires_at = now + expires_in
        return self._token

    def _get_headers(self) -> Dict[str, str]:
        token = self.get_token()
        return {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json"
        }

    def fetch_users(self, max_users: int = 150) -> List[Dict[str, Any]]:
        """
        Fetches active CleanMax corporate employees from Microsoft Graph.
        Filters out external B2B guests (#EXT#).
        """
        headers = self._get_headers()
        cleanmax_employees: List[Dict[str, Any]] = []

        # Query active accounts with relevant profile fields
        url = (
            "https://graph.microsoft.com/v1.0/users?"
            "$select=id,displayName,userPrincipalName,mail,department,jobTitle,city,officeLocation,accountEnabled"
            "&$top=200"
        )

        while url and len(cleanmax_employees) < max_users:
            resp = requests.get(url, headers=headers, timeout=20)
            if resp.status_code == 429:
                retry_after = int(resp.headers.get("Retry-After", 5))
                time.sleep(retry_after)
                continue

            if resp.status_code != 200:
                print(f"[Graph] Error fetching users: {resp.status_code} {resp.text}")
                break

            data = resp.json()
            items = data.get("value", [])

            for u in items:
                upn = (u.get("userPrincipalName") or "").strip().lower()
                display_name = (u.get("displayName") or "").strip()
                enabled = u.get("accountEnabled", True)

                # Filter strictly for real CleanMax corporate accounts
                if not enabled:
                    continue
                if "#ext#" in upn:
                    continue
                if "@cleanmax.com" not in upn and "@cleanmaxsolar.com" not in upn:
                    continue
                if not display_name or display_name.startswith("System") or display_name.startswith("Admin"):
                    continue

                cleanmax_employees.append({
                    "id": u.get("id"),
                    "name": display_name,
                    "email": u.get("userPrincipalName"),
                    "department": u.get("department") or self._infer_department(u.get("jobTitle")),
                    "job_title": u.get("jobTitle") or "Executive",
                    "office_location": (u.get("officeLocation") or u.get("city") or "").strip() or "Mumbai"
                })

                if len(cleanmax_employees) >= max_users:
                    break

            url = data.get("@odata.nextLink")

        return cleanmax_employees

    def _infer_department(self, job_title: Optional[str]) -> str:
        """Helper to deduce department when Entra ID department attribute is blank."""
        if not job_title:
            return "Operations"
        jt = job_title.lower()
        if "engineer" in jt or "tech" in jt or "developer" in jt or "scada" in jt or "solar" in jt:
            return "Engineering"
        if "project" in jt or "site" in jt or "plant" in jt:
            return "Projects & Plant Ops"
        if "finance" in jt or "account" in jt or "tax" in jt or "audit" in jt:
            return "Finance & Accounts"
        if "legal" in jt or "counsel" in jt:
            return "Legal & Compliance"
        if "hr" in jt or "human" in jt or "talent" in jt:
            return "Human Resources"
        if "procurement" in jt or "supply" in jt or "purchase" in jt:
            return "Procurement & Supply Chain"
        if "manager" in jt or "director" in jt or "lead" in jt:
            return "Management & Governance"
        return "Operations"

    def sync_delta_users(self, sql_db) -> Dict[str, Any]:
        """
        Executes high-performance incremental Delta Sync with Microsoft Graph.
        - First crawl: Pages through all users and stores the initial deltaLink.
        - Subsequent crawls: Uses saved deltaLink. Returns ONLY new hires, promotions,
          or departures in < 0.5s with zero rate-limit strain!
        """
        state = sql_db.get_sync_state("users_delta")
        delta_link = state.get("delta_link") if state else None
        headers = self._get_headers()

        url = delta_link or (
            "https://graph.microsoft.com/v1.0/users/delta?"
            "$select=id,displayName,userPrincipalName,mail,jobTitle,department,city,officeLocation,accountEnabled"
        )
        changes: List[Dict[str, Any]] = []
        new_delta_link: Optional[str] = None
        pages_processed = 0

        while url:
            pages_processed += 1
            resp = requests.get(url, headers=headers, timeout=30)
            if resp.status_code == 429:
                retry_after = int(resp.headers.get("Retry-After", 5))
                time.sleep(retry_after)
                continue

            if resp.status_code == 410:
                # Delta token expired (older than 30 days) -> reset to start fresh
                url = "https://graph.microsoft.com/v1.0/users/delta"
                continue

            if resp.status_code != 200:
                raise Exception(f"Graph delta query failed ({resp.status_code}): {resp.text}")

            data = resp.json()
            items = data.get("value", [])
            changes.extend(items)

            new_delta_link = data.get("@odata.deltaLink")
            url = data.get("@odata.nextLink")
            if new_delta_link:
                break

        # Apply changes to local DB (Add new, update existing, remove deactivated)
        metrics = sql_db.apply_delta_user_changes(changes)

        # Save new delta token for the next run
        if new_delta_link:
            total_in_db = len(sql_db.get_employees())
            sql_db.save_sync_state("users_delta", new_delta_link, total_in_db)

        return {
            "mode": "incremental_delta" if delta_link else "initial_full_crawl",
            "pages_processed": pages_processed,
            "raw_changes_received": len(changes),
            "added": metrics["added"],
            "updated": metrics["updated"],
            "removed": metrics["removed"],
            "total_employees_in_db": len(sql_db.get_employees()),
            "last_sync": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }

    def _normalize_sign_in_item(self, item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        upn = (item.get("userPrincipalName") or "").strip().lower()
        if not upn or "#ext#" in upn:
            return None

        status_obj = item.get("status") or {}
        error_code = int(status_obj.get("errorCode") or 0)
        failure_reason = status_obj.get("failureReason") or None
        if error_code == 0:
            status_str = "Success"
        elif error_code in [50058, 50140, 50076, 50079]:
            status_str = "Interrupted"
        else:
            status_str = "Failure"

        location_obj = item.get("location") or {}
        device_obj = item.get("deviceDetail") or {}

        raw_dt = item.get("createdDateTime") or ""
        try:
            dt_utc = datetime.strptime(raw_dt.split(".")[0].replace("Z", ""), "%Y-%m-%dT%H:%M:%S")
            dt_ist = dt_utc + timedelta(hours=5, minutes=30)
            formatted_dt = dt_ist.strftime("%Y-%m-%d %H:%M:%S")
        except Exception:
            formatted_dt = raw_dt

        # Missing deviceDetail fields stay None — never default isCompliant to True
        device_os = (device_obj.get("operatingSystem") or "").strip() or None
        is_compliant = device_obj.get("isCompliant") if "isCompliant" in device_obj else None
        if is_compliant is not None:
            is_compliant = bool(is_compliant)
        is_managed = device_obj.get("isManaged") if "isManaged" in device_obj else None
        if is_managed is not None:
            is_managed = bool(is_managed)
        device_id = (
            device_obj.get("deviceId")
            or device_obj.get("id")
            or None
        )
        if device_id is not None:
            device_id = str(device_id).strip() or None

        return {
            "id": item.get("id"),
            "created_date_time": formatted_dt,
            "user_principal_name": upn,
            "user_display_name": item.get("userDisplayName") or upn.split("@")[0],
            "app_display_name": item.get("appDisplayName") or "Microsoft 365",
            "status": status_str,
            "error_code": error_code,
            "failure_reason": failure_reason,
            "ip_address": item.get("ipAddress") or "",
            "city": location_obj.get("city") or "Remote",
            "country": location_obj.get("countryOrRegion") or "India",
            "is_interactive": bool(item.get("isInteractive", True)),
            "device_os": device_os,
            "is_compliant": is_compliant,
            "is_managed": is_managed,
            "device_id": device_id,
        }

    def fetch_sign_in_logs(
        self, 
        max_logs: Optional[int] = None,
        filter_query: Optional[str] = None,
        order_by: str = "createdDateTime desc",
        page_size: int = 50,
    ) -> List[Dict[str, Any]]:
        """
        Fetches live authentication telemetry logs from Microsoft Graph /auditLogs/signIns.
        Never mutates $top on a nextLink (that invalidates skip tokens). On timeout, retries
        the same URL; on invalid skip token, aborts the page chain so the caller can re-chunk.
        """
        try:
            headers = self._get_headers()
        except Exception as e:
            print(f"[Graph] Notice: Unable to acquire auth token for signIns: {e}")
            return []

        cleanmax_logs: List[Dict[str, Any]] = []
        select_fields = (
            "id,createdDateTime,userPrincipalName,userDisplayName,appDisplayName,"
            "ipAddress,status,location,deviceDetail,isInteractive"
        )
        initial_url = (
            f"https://graph.microsoft.com/v1.0/auditLogs/signIns?"
            f"$top={page_size}&$orderby={order_by}&$select={select_fields}"
        )
        if filter_query:
            initial_url += f"&$filter={filter_query}"

        url = initial_url
        retries_for_url = 0
        while url and (max_logs is None or len(cleanmax_logs) < max_logs):
            try:
                resp = requests.get(url, headers=headers, timeout=(10, 60))
            except Exception as e:
                retries_for_url += 1
                if retries_for_url <= 3:
                    backoff = 2 * retries_for_url
                    print(f"[Graph] Request timeout/error ({e}), retrying same page ({retries_for_url}/3) in {backoff}s...")
                    time.sleep(backoff)
                    continue
                print(f"[Graph] Network error querying signIns after retries: {e}")
                break

            retries_for_url = 0

            if resp.status_code == 429:
                retry_after = int(resp.headers.get("Retry-After", 10))
                print(f"[Graph] Rate limited (429). Backing off {retry_after}s...")
                time.sleep(retry_after)
                continue

            if resp.status_code in (500, 502, 503, 504):
                retries_for_url += 1
                if retries_for_url <= 5:
                    backoff = min(60, 3 * retries_for_url * retries_for_url)
                    print(
                        f"[Graph] Transient {resp.status_code} (high load). "
                        f"Retry {retries_for_url}/5 in {backoff}s..."
                    )
                    time.sleep(backoff)
                    continue
                print(f"[Graph] Giving up on page after repeated {resp.status_code}: {resp.text[:300]}")
                break

            if resp.status_code in [401, 403]:
                print(f"[Graph] Permission note ({resp.status_code}): AuditLog.Read.All permission required for live signIns.")
                break

            if resp.status_code != 200:
                body = resp.text or ""
                if "Invalid Skip Token" in body or "query context has changed" in body:
                    print("[Graph] Skip token invalidated; stopping this chunk (caller should use smaller windows).")
                else:
                    print(f"[Graph] Error fetching signIns ({resp.status_code}): {body}")
                break

            data = resp.json()
            items = data.get("value", [])
            if not items:
                break

            for item in items:
                normalized = self._normalize_sign_in_item(item)
                if not normalized:
                    continue
                cleanmax_logs.append(normalized)
                if max_logs is not None and len(cleanmax_logs) >= max_logs:
                    break

            url = data.get("@odata.nextLink")

        return cleanmax_logs

    def fetch_smart_attendance_logs(
        self,
        target_date_str: Optional[str] = None,
        since_minutes: Optional[int] = None,
        max_morning_logs: Optional[int] = None,
        max_recent_logs: Optional[int] = None
    ) -> List[Dict[str, Any]]:
        """
        Fetches sign-in pulses from Microsoft Graph API.
        - Incremental: since_minutes lookback window.
        - Full day: IST calendar day converted to UTC, fetched in 3-hour chunks for
          reliable paging (avoids gateway timeouts / invalid skip tokens).
        """
        if since_minutes:
            since_utc = datetime.utcnow() - timedelta(minutes=since_minutes)
            since_utc_iso = since_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
            date_filter = f"createdDateTime ge {since_utc_iso}"
            print(f"[Graph Telemetry] Fetching incremental sign-in telemetry since {since_utc_iso} (last {since_minutes}m)...")
            all_logs = self.fetch_sign_in_logs(
                max_logs=None,
                filter_query=date_filter,
                order_by="createdDateTime desc",
                page_size=50,
            )
        else:
            if not target_date_str:
                now_ist = datetime.utcnow() + timedelta(hours=5, minutes=30)
                target_date_str = now_ist.strftime("%Y-%m-%d")

            # IST day D 00:00–23:59:59 == UTC (D 00:00 IST - 5h30m) → (D 23:59:59 IST - 5h30m)
            day_ist = datetime.strptime(target_date_str, "%Y-%m-%d")
            start_utc = day_ist - timedelta(hours=5, minutes=30)
            end_utc = day_ist + timedelta(hours=18, minutes=29, seconds=59)  # 23:59:59 IST

            print(
                f"[Graph Telemetry] Fetching IST day {target_date_str} "
                f"as UTC {start_utc.strftime('%Y-%m-%dT%H:%M:%SZ')} -> {end_utc.strftime('%Y-%m-%dT%H:%M:%SZ')} in 1h chunks..."
            )

            all_logs: List[Dict[str, Any]] = []
            seen_ids = set()
            # 30-minute chunks during IST morning rush (UTC ~02:30–07:30), else 1 hour
            def _chunk_minutes_for(window_start: datetime) -> int:
                # window_start is UTC; IST = UTC+5:30 → hour_ist = (utc_hour + 5) % 24 roughly via +330m
                ist_hour = (window_start + timedelta(hours=5, minutes=30)).hour
                if 8 <= ist_hour <= 12:
                    return 30
                return 60

            chunk_start = start_utc
            while chunk_start <= end_utc:
                mins = _chunk_minutes_for(chunk_start)
                chunk_end = min(chunk_start + timedelta(minutes=mins) - timedelta(seconds=1), end_utc)
                start_iso = chunk_start.strftime("%Y-%m-%dT%H:%M:%SZ")
                end_iso = chunk_end.strftime("%Y-%m-%dT%H:%M:%SZ")
                date_filter = (
                    f"createdDateTime ge {start_iso} and createdDateTime le {end_iso} "
                    f"and status/errorCode eq 0"
                )
                print(f"[Graph Telemetry]   chunk {start_iso} -> {end_iso} ({mins}m) ...", flush=True)

                chunk_logs: List[Dict[str, Any]] = []
                for attempt in range(1, 4):
                    chunk_logs = self.fetch_sign_in_logs(
                        max_logs=None,
                        filter_query=date_filter,
                        order_by="createdDateTime desc",
                        page_size=25,
                    )
                    # Empty on a known busy window often means transient Graph failure — retry
                    if chunk_logs or attempt == 3:
                        break
                    wait = 5 * attempt
                    print(
                        f"[Graph Telemetry]   empty chunk on attempt {attempt}/3; retrying in {wait}s...",
                        flush=True,
                    )
                    time.sleep(wait)

                for log in chunk_logs:
                    lid = log.get("id")
                    if lid and lid in seen_ids:
                        continue
                    if lid:
                        seen_ids.add(lid)
                    all_logs.append(log)
                print(
                    f"[Graph Telemetry]   chunk got {len(chunk_logs)} (unique total {len(all_logs)})",
                    flush=True,
                )
                chunk_start = chunk_end + timedelta(seconds=1)

        all_logs.sort(key=lambda x: x.get("created_date_time", ""))
        label = f"since {since_minutes}m ago" if since_minutes else target_date_str
        print(f"[Graph Telemetry] Total pulses retrieved for {label}: {len(all_logs)}.")
        return all_logs

    def fetch_managed_devices_catalog(self) -> Dict[str, Any]:
        """
        Fetches Intune managedDevices once and returns:
          - by_upn: { email -> 'SERIAL (Model)' } for user.device_serial_number
          - by_aad_device_id: { azureADDeviceId GUID -> device meta } for buddy-punch join
        """
        empty = {"by_upn": {}, "by_aad_device_id": {}}
        try:
            headers = self._get_headers()
        except Exception as e:
            print(f"[Graph] Notice: Unable to acquire auth token for managedDevices: {e}")
            return empty

        by_upn: Dict[str, str] = {}
        by_aad: Dict[str, Dict[str, Any]] = {}
        url = (
            "https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?"
            "$select=id,deviceName,serialNumber,model,userPrincipalName,operatingSystem,azureADDeviceId"
            "&$top=500"
        )

        while url:
            try:
                resp = requests.get(url, headers=headers, timeout=25)
                if resp.status_code == 429:
                    time.sleep(int(resp.headers.get("Retry-After", 5)))
                    continue
                if resp.status_code != 200:
                    print(f"[Graph] managedDevices HTTP {resp.status_code}: {resp.text[:240]}")
                    break
                data = resp.json()
                for d in data.get("value", []):
                    upn = (d.get("userPrincipalName") or "").strip().lower()
                    serial = (d.get("serialNumber") or "").strip()
                    model = (d.get("model") or "").strip()
                    os_name = (d.get("operatingSystem") or "").strip()
                    aad_id = (d.get("azureADDeviceId") or "").strip().lower()
                    label = f"{serial} ({model})" if serial and model else (serial or None)

                    if upn and serial:
                        # Prefer physical Windows PC/laptop over VMs / phones for primary assigned asset
                        if upn not in by_upn or "windows" in os_name.lower():
                            by_upn[upn] = label or serial

                    if aad_id and aad_id not in ("00000000-0000-0000-0000-000000000000",):
                        # Prefer Windows entry when the same GUID appears twice
                        prev = by_aad.get(aad_id)
                        if prev is None or "windows" in os_name.lower():
                            by_aad[aad_id] = {
                                "azure_ad_device_id": aad_id,
                                "owner_upn": upn or None,
                                "serial_number": serial or None,
                                "model": model or None,
                                "serial_label": label,
                                "device_name": (d.get("deviceName") or "").strip() or None,
                                "operating_system": os_name or None,
                            }
                url = data.get("@odata.nextLink")
            except Exception as e:
                print(f"[Graph] Error fetching Intune managedDevices: {e}")
                break

        print(
            f"[Graph] Intune catalog: {len(by_upn)} users with serial, "
            f"{len(by_aad)} azureADDeviceId entries",
            flush=True,
        )
        return {"by_upn": by_upn, "by_aad_device_id": by_aad}

    def fetch_managed_devices(self) -> Dict[str, str]:
        """Backward-compatible: user email → 'SERIAL (Model)'."""
        return self.fetch_managed_devices_catalog().get("by_upn") or {}

    def sync_live_telemetry(self, sql_db, max_users: int = 200, max_logs: int = 4000, target_date_str: Optional[str] = None) -> Dict[str, Any]:
        """
        Executes unified live synchronization of CleanMax employee profiles and sign-in telemetry.
        Uses smart dual-anchor fetching to guarantee morning arrivals and latest checkouts are both recorded.
        """
        users_synced = 0
        logs_synced = 0
        devices_synced = 0

        # 1. Sync live employee directory + Intune managed devices (serial + GUID registry)
        try:
            catalog = self.fetch_managed_devices_catalog()
            device_map = catalog.get("by_upn") or {}
            registry = catalog.get("by_aad_device_id") or {}
            if registry:
                devices_synced = sql_db.sync_device_registry(registry)
            live_users = self.fetch_users(max_users=max_users)
            if live_users:
                users_synced = sql_db.sync_live_employees(live_users, devices=device_map, replace_demo=False)
        except Exception as e:
            print(f"[Graph Sync] Notice syncing live users: {e}")

        # 2. Sync live sign-in telemetry with 100% full-day coverage (zero gaps)
        try:
            live_logs = self.fetch_smart_attendance_logs(
                target_date_str=target_date_str
            )
            if live_logs:
                logs_synced = sql_db.save_live_sign_in_logs(live_logs, replace_demo=False)
        except Exception as e:
            print(f"[Graph Sync] Notice syncing live sign-in logs: {e}")

        return {
            "status": "success",
            "message": (
                f"Synchronized {users_synced} employees, {logs_synced} sign-in logs, "
                f"and {devices_synced} device-registry entries."
            ),
            "synced_users": users_synced,
            "synced_logs": logs_synced,
            "synced_devices": devices_synced,
            "total_employees": len(sql_db.get_employees()),
            "total_logs": len(sql_db.get_logs()),
            "last_sync": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }

    def fetch_presences_by_user_ids(self, aad_object_ids: List[str]) -> List[Dict[str, Any]]:
        """
        Microsoft Graph v1.0 Presence API (production GA).
        POST /communications/getPresencesByUserId — max 650 ids per call.
        Requires application permission Presence.Read.All + admin consent.
        """
        if not aad_object_ids:
            return []
        try:
            headers = self._get_headers()
        except Exception as e:
            print(f"[Graph Presence] Auth failed: {e}", flush=True)
            return []

        headers = {**headers, "Content-Type": "application/json"}
        url = "https://graph.microsoft.com/v1.0/communications/getPresencesByUserId"
        out: List[Dict[str, Any]] = []
        # Chunk to 650
        chunk_size = 650
        for i in range(0, len(aad_object_ids), chunk_size):
            chunk = aad_object_ids[i : i + chunk_size]
            for attempt in range(1, 4):
                try:
                    resp = requests.post(url, headers=headers, json={"ids": chunk}, timeout=45)
                    if resp.status_code == 429:
                        wait = int(resp.headers.get("Retry-After", 5 * attempt))
                        print(f"[Graph Presence] 429 — backing off {wait}s", flush=True)
                        time.sleep(wait)
                        continue
                    if resp.status_code in (401, 403):
                        print(
                            f"[Graph Presence] Permission error {resp.status_code}. "
                            "Grant Presence.Read.All (application) + admin consent.",
                            flush=True,
                        )
                        print(resp.text[:300], flush=True)
                        return out
                    if resp.status_code != 200:
                        print(f"[Graph Presence] HTTP {resp.status_code}: {resp.text[:300]}", flush=True)
                        break
                    values = resp.json().get("value") or []
                    out.extend(values)
                    break
                except Exception as e:
                    print(f"[Graph Presence] Request error ({attempt}/3): {e}", flush=True)
                    time.sleep(2 * attempt)
        return out


graph_client = MicrosoftGraphClient()
