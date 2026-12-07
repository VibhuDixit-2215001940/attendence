import uuid
from fastapi import APIRouter, HTTPException
from app.models import LoginRequest, LoginResponse, UserAuthInfo
from app.database import sql_db

router = APIRouter(prefix="/auth", tags=["Authentication"])

# Shared demo password for any seeded employee email (not shown in the UI).
EMPLOYEE_DEMO_PASSWORD = "DemoEmp1!"

SUPERADMIN = {
    "email": "admin@attendance.local",
    "password": "DemoAdmin1!",
    "name": "Jordan Blake",
    "role": "superadmin",
    "department": "Administration",
    "designation": "IT Operations Lead",
    "employee_id": "EMP-001",
    "avatar": "JB",
}

HR_ACCOUNT = {
    "email": "hr@attendance.local",
    "password": "DemoHr1!",
    "name": "Priya Sharma",
    "role": "hr",
    "department": "Human Resources",
    "designation": "HR Operations Manager",
    "employee_id": "EMP-002",
    "avatar": "PS",
}


def _avatar(name: str) -> str:
    parts = [p for p in (name or "").split() if p]
    if not parts:
        return "EM"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[1][0]).upper()


@router.get("/demo-accounts")
def get_demo_accounts():
    """Credentials are no longer exposed to the client."""
    return []


@router.post("/login", response_model=LoginResponse)
def login_user(payload: LoginRequest):
    email_clean = payload.email.strip().lower()
    pass_clean = payload.password.strip()

    if not email_clean or not pass_clean:
        raise HTTPException(status_code=401, detail="Email and password are required.")

    if email_clean == SUPERADMIN["email"]:
        if pass_clean == SUPERADMIN["password"]:
            return LoginResponse(
                token=f"auth-token-{uuid.uuid4().hex[:12]}",
                user=UserAuthInfo(
                    id="USR-SUPERADMIN-01",
                    email=SUPERADMIN["email"],
                    name=SUPERADMIN["name"],
                    role=SUPERADMIN["role"],
                    department=SUPERADMIN["department"],
                    designation=SUPERADMIN["designation"],
                    employee_id=SUPERADMIN["employee_id"],
                    avatar=SUPERADMIN["avatar"],
                ),
            )
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    if email_clean == HR_ACCOUNT["email"] or email_clean == "priya.sharma@attendance.local":
        if pass_clean == HR_ACCOUNT["password"] or pass_clean == EMPLOYEE_DEMO_PASSWORD:
            return LoginResponse(
                token=f"auth-token-{uuid.uuid4().hex[:12]}",
                user=UserAuthInfo(
                    id="USR-HR-02",
                    email=HR_ACCOUNT["email"],
                    name=HR_ACCOUNT["name"],
                    role=HR_ACCOUNT["role"],
                    department=HR_ACCOUNT["department"],
                    designation=HR_ACCOUNT["designation"],
                    employee_id=HR_ACCOUNT["employee_id"],
                    avatar=HR_ACCOUNT["avatar"],
                ),
            )
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    emps = sql_db.get_employees()
    matched_emp = next(
        (e for e in emps if e.email.lower() == email_clean or e.id.lower() == email_clean),
        None,
    )
    if matched_emp:
        if pass_clean == EMPLOYEE_DEMO_PASSWORD:
            is_hr_dept = "human resource" in (matched_emp.department or "").lower()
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
                    avatar=_avatar(matched_emp.name),
                ),
            )
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    raise HTTPException(status_code=401, detail="Invalid email or password.")
