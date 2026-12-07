from typing import List
from fastapi import APIRouter
from app.models import Employee
from app.database import sql_db

router = APIRouter(prefix="/employees", tags=["Employees"])

@router.get("", response_model=List[Employee])
@router.get("/", response_model=List[Employee], include_in_schema=False)
def get_employees():
    return sql_db.get_employees()
