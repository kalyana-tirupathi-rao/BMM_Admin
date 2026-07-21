"""
Seed the Atlas database with realistic sample data for the BMM Admin portal.

Creates/populates the collections the backend actually reads from:
    employees, attendance, daily_updates, activities, leaves

Run once:  python seed_data.py
Re-running is safe: it clears these collections first, then re-inserts.
"""
import asyncio
import os
from datetime import datetime, timedelta

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv()

URL = os.getenv("PREVIOUS_MONGODB_URL") or os.getenv("MONGODB_URL")
DBN = os.getenv("PREVIOUS_DATABASE_NAME", "employee_db")

EMPLOYEES = [
    {
        "employee_id": "EMP001",
        "full_name": "Venkatesh Rao",
        "role": "Field",
        "department": "Coordinator",
        "email": "venkatesh.r@bmm.org",
        "phone": "+91 98765 43210",
        "gender": "Male",
        "date_of_birth": "1990-05-15",
        "joining_date": "2024-01-10",
        "address": "123 Gandhi Road, Village A, Mandal HQ",
        "village": "Village A",
        "mandal": "Mandal HQ",
        "district": "Guntur",
        "profile_photo_b64": None,
    },
    {
        "employee_id": "EMP002",
        "full_name": "Alice Smith",
        "role": "Senior",
        "department": "Surveyor",
        "email": "alice.smith@bmm.org",
        "phone": "+91 91234 56789",
        "gender": "Female",
        "date_of_birth": "1992-08-22",
        "joining_date": "2023-06-01",
        "address": "45 Nehru Street, Village B",
        "village": "Village B",
        "mandal": "West Mandal",
        "district": "Krishna",
        "profile_photo_b64": None,
    },
    {
        "employee_id": "EMP003",
        "full_name": "Bob Johnson",
        "role": "Junior",
        "department": "Field Officer",
        "email": "bob.johnson@bmm.org",
        "phone": "+91 99887 76655",
        "gender": "Male",
        "date_of_birth": "1995-03-30",
        "joining_date": "2025-02-15",
        "address": "78 Tagore Lane, Village C",
        "village": "Village C",
        "mandal": "East Mandal",
        "district": "Guntur",
        "profile_photo_b64": None,
    },
]


def _attendance_for(emp_id):
    rows = []
    today = datetime.now()
    for i in range(5):
        d = today - timedelta(days=i)
        rows.append({
            "employee_id": emp_id,
            "login_date": d.strftime("%Y-%m-%d"),
            "login_time": "09:00 AM",
            "logout_time": "05:30 PM",
            "attendance_status": "Present",
            "hrs": "8.5 hrs",
            "full_address": "Office HQ",
            "logout_full_address": "Field Site",
        })
    return rows


def _updates_for(emp_id):
    return [{
        "employee_id": emp_id,
        "created_at": datetime.now() - timedelta(days=1),
        "notes": f"{emp_id}: Completed household survey for 12 families.",
        "images": [],
    }]


def _activities_for(emp_id):
    return [{
        "employee_id": emp_id,
        "created_at": datetime.now() - timedelta(days=2),
        "title": "Village Visit",
        "description": f"{emp_id} conducted an awareness session.",
    }]


def _leaves_for(emp_id):
    start = datetime.now() + timedelta(days=3)
    end = start + timedelta(days=2)
    return [{
        "employee_id": emp_id,
        "created_at": datetime.now(),
        "leave_type": "Casual Leave",
        "start_date": start.strftime("%Y-%m-%d"),
        "end_date": end.strftime("%Y-%m-%d"),
        "reason": "Personal work",
        "status": "Pending",
    }]


async def main():
    print("Connecting to:", DBN)
    client = AsyncIOMotorClient(URL, serverSelectionTimeoutMS=8000)
    await client.admin.command("ping")
    db = client[DBN]

    attendance, updates, activities, leaves = [], [], [], []
    for e in EMPLOYEES:
        attendance += _attendance_for(e["employee_id"])
        updates += _updates_for(e["employee_id"])
        activities += _activities_for(e["employee_id"])
        leaves += _leaves_for(e["employee_id"])

    # Clear and repopulate
    for name in ("employees", "attendance", "daily_updates", "activities", "leaves"):
        await db[name].delete_many({})

    await db.employees.insert_many(EMPLOYEES)
    await db.attendance.insert_many(attendance)
    await db.daily_updates.insert_many(updates)
    await db.activities.insert_many(activities)
    await db.leaves.insert_many(leaves)

    print("Seeded:")
    print("  employees   :", await db.employees.count_documents({}))
    print("  attendance  :", await db.attendance.count_documents({}))
    print("  daily_updates:", await db.daily_updates.count_documents({}))
    print("  activities  :", await db.activities.count_documents({}))
    print("  leaves      :", await db.leaves.count_documents({}))
    print("Done.")


if __name__ == "__main__":
    asyncio.run(main())
