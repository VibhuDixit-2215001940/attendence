# Attendance

Microsoft Intune Sign-In Logs attendance portal.

An intelligent workforce attendance & analytics platform that transforms **Microsoft Intune / Entra ID (Azure AD) Sign-In logs** into a comprehensive **greytHR-style attendance management system**.

Designed for organizations that do not have traditional biometric attendance hardware or third-party HRMS software, leveraging existing Microsoft 365 cloud authentication telemetry.

---

## 🚀 Key Features

### 1. greytHR-Style Attendance Matrix Grid
- **Interactive Multi-Day View**: Maps employees across calendar days with status badges:
  - 🟢 `P`: Present (Full day $\ge$ 8.0 hrs, On-Time)
  - 🟡 `L`: Late Check-in (First login after shift grace period)
  - 🟠 `HD`: Half Day (Active duration between 4.0h – 8.0h)
  - 🔵 `WFH`: Work From Home (Authenticated from residential / non-office IP)
  - 🔴 `A`: Absent (Zero sign-in telemetry on scheduled workdays)
  - ⚪ `WO`: Weekend / Day Off
- **Drill-Down Modal**: Click any cell to inspect exact Punch-In, Punch-Out, Net Hours, IP address, Device OS, and sign-in pulse frequency.
- **Search & Department Filters**: Instant filtering by employee name, email, or department.
- **Export to CSV**: Download calculated attendance registers with one click.

### 2. Matrix Visuals & Workforce Analytics
- **Peak Sign-In Rush Hour Curve**: Area chart showing login surges (8:30 AM – 10:30 AM) vs active user count.
- **Working Hours Histogram**: Distribution of workforce categorized by hours logged (`<4h`, `4-6h`, `6-8h`, `8-9h`, `>9h`).
- **14-Day Attendance Trend**: Stacked bar visual showing historical daily trends across Present, Late, and WFH.
- **Workplace Mode Donut Chart**: Corporate Office (WFO) vs Remote (WFH) breakdown.
- **Department Attendance Leaderboard**: Percentage attendance and average daily hours by team (IT, Engineering, HR, Sales, Finance).

### 3. Automated Daily Punch Roster
- Displays the daily roster with automated Punch-In (first interactive sign-in), Punch-Out (latest active telemetry), and calculated working hours with configurable lunch deductions.

### 4. Raw Intune Sign-In Log Explorer
- A replica view matching the **Microsoft Intune admin center** (`Home > Users | Sign-in logs`) with fields:
  - Date (Local), Request ID, User, Application, Status, Sign-in error code, IP address, Location.
- Gives IT administrators full transparency into how raw logs translate into attendance records.

### 5. Dual Data Ingestion Modes
- **Pre-Seeded 30-Day Enterprise Data**: Loaded with realistic data for 15+ employees across multiple departments for immediate live demo presentation.
- **Intune CSV Drag-and-Drop Ingestion**: Click **Import Logs** to upload real CSV files downloaded directly from the Intune portal.
- **Configurable Shift Rules**: Adjust Shift Start Time (09:30 AM), Late Grace (15 mins), Minimum Full/Half Day Hours, and Office Corporate IP subnets.

---

## 🛠️ Tech Stack

- **Backend**: Python 3.10+, FastAPI, Uvicorn, Pandas, Pydantic, MSAL
- **Frontend**: React 19, Vite, Tailwind CSS v4, Lucide Icons, Recharts, Axios

---

## ⚡ Quick Start (Terminal)

### 1. Backend Server:
```bash
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Swagger API Documentation: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

### 2. Frontend Development Server:
```bash
cd frontend
npm run dev
```
Portal UI: [http://localhost:5173](http://localhost:5173)


#### Frontend:
```bash
cd frontend
npm run dev
```

---

## 📐 Attendance Calculation Logic

| Metric | Telemetric Extraction Logic |
| :--- | :--- |
| **Punch-In (Check-In)** | Earliest successful interactive sign-in (`status.errorCode == 0`) of the day. |
| **Punch-Out (Check-Out)** | Latest successful activity pulse (interactive or token refresh) before midnight. |
| **Net Working Hours** | $\text{Punch-Out} - \text{Punch-In}$ (minus 45-min lunch break if total span $\ge 5$ hours). |
| **Punctuality (Late)** | First sign-in occurs after $\text{Shift Start} + \text{Grace Period}$ (e.g. after 09:45 AM). |
| **Work Mode (WFO / WFH)** | Matched against registered Corporate Office Public IP prefixes (`122.161.`, `182.74.`, `203.122.`). |
