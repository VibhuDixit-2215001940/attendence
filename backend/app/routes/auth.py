import uuid
from fastapi import APIRouter, HTTPException
from app.models import LoginRequest, LoginResponse, UserAuthInfo
from app.database import sql_db

router = APIRouter(prefix="/auth", tags=["Authentication"])

DEMO_ACCOUNTS_CATALOG = [
    {
        "email": "admin@cleanmax.com",
        "password": "admin123",
        "name": "Vibhu Dixit",
        "role": "superadmin",
        "badge": "Super Admin",
        "category": "Governance",
        "designation": "Executive IT Lead",
        "department": "Administration & Leadership",
        "employee_id": "EMP000",
        "description": "Full unconstrained control over Shift Rules, Raw Intune Diagnostics, Matrix, and Policy Engine."
    },
    {
        "email": "hr@cleanmax.com",
        "password": "hr123",
        "name": "Amit Verma",
        "role": "hr",
        "badge": "HR Manager",
        "category": "Human Resources",
        "designation": "HR Operations Specialist",
        "department": "Human Resources",
        "employee_id": "EMP005",
        "description": "Company-wide Attendance Matrix, Daily Roster, Late arrivals insights, and CSV export."
    },
    {
        "email": "avinash.peruri@cleanmax.com",
        "password": "emp123",
        "name": "Avinash Peruri",
        "role": "employee",
        "badge": "Employee",
        "category": "Information Technology",
        "designation": "Deputy Manager",
        "department": "Information Technology",
        "employee_id": "CM-1329",
        "description": "greytHR-style Self Service: Personal attendance calendar, in/out punches, and telemetry summary."
    }
]

@router.get("/demo-accounts")
def get_demo_accounts():
    """Returns preset demo persona credentials for easy one-click testing."""
    return DEMO_ACCOUNTS_CATALOG

@router.post("/login", response_model=LoginResponse)
def login_user(payload: LoginRequest):
    email_clean = payload.email.strip().lower()
    pass_clean = payload.password.strip()

    # 1. Super Admin check
    if email_clean in ["admin@cleanmax.com", "admin@meridian.com", "vibhu.dixit@cleanmax.com", "admin"]:
        if pass_clean in ["admin123", "admin", "cleanmax123", "password"]:
            return LoginResponse(
                token=f"auth-token-{uuid.uuid4().hex[:12]}",
                user=UserAuthInfo(
                    id="USR-SUPERADMIN-01",
                    email="admin@cleanmax.com",
                    name="Vibhu Dixit",
                    role="superadmin",
                    department="Administration & Governance",
                    designation="Executive IT Lead & Super Admin",
                    employee_id="EMP000",
                    avatar="VD"
                )
            )
        else:
            raise HTTPException(status_code=401, detail="Invalid password for Super Admin. Demo password is: admin123")

    # 2. HR Manager check
    if email_clean in ["hr@cleanmax.com", "hr@meridian.com", "amit.verma@company.com", "hr"]:
        if pass_clean in ["hr123", "hr", "password", "cleanmax123"]:
            return LoginResponse(
                token=f"auth-token-{uuid.uuid4().hex[:12]}",
                user=UserAuthInfo(
                    id="USR-HR-05",
                    email="amit.verma@company.com",
                    name="Amit Verma",
                    role="hr",
                    department="Human Resources",
                    designation="HR Operations Specialist",
                    employee_id="EMP005",
                    avatar="AV"
                )
            )
        else:
            raise HTTPException(status_code=401, detail="Invalid password for HR Manager. Demo password is: hr123")

    # 3. Normal Employee check (Avinash Peruri default demo)
    if email_clean in ["employee@cleanmax.com", "avinash.peruri@cleanmax.com", "employee", "emp"]:
        if pass_clean in ["emp123", "emp", "password", "employee"]:
            return LoginResponse(
                token=f"auth-token-{uuid.uuid4().hex[:12]}",
                user=UserAuthInfo(
                    id="CM-1329",
                    email="avinash.peruri@cleanmax.com",
                    name="Avinash Peruri",
                    role="employee",
                    department="Information Technology",
                    designation="Deputy Manager",
                    employee_id="CM-1329",
                    avatar="AP"
                )
            )
        else:
            raise HTTPException(status_code=401, detail="Invalid password for Employee. Demo password is: emp123")

    # 4. Any Employee in the database
    emps = sql_db.get_employees()
    matched_emp = next((e for e in emps if e.email.lower() == email_clean or e.id.lower() == email_clean), None)
    if matched_emp:
        if pass_clean in ["emp123", "password", "123456", "admin123", "hr123"]:
            initials = "".join([part[0] for part in matched_emp.name.split()[:2]]).upper() or "EM"
            is_hr_dept = "human resource" in matched_emp.department.lower() or "hr" in matched_emp.department.lower()
            role = "hr" if is_hr_dept else "employee"
            return LoginResponse(
                token=f"auth-token-{uuid.uuid4().hex[:12]}",
                user=UserAuthInfo(
                    id=f"USR-{matched_emp.id}",
                    email=matched_emp.email,
                    name=matched_emp.name,
                    role=role,
                    department=matched_emp.department,
                    designation=matched_emp.role,
                    employee_id=matched_emp.id,
                    avatar=initials
                )
            )
        else:
            raise HTTPException(status_code=401, detail="Invalid password. Demo password is: emp123")

    raise HTTPException(
        status_code=401,
        detail="User not recognized. Try one of the 1-click demo personas (Super Admin, HR, Employee) below."
    )
