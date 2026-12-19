import os
from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import re
import secrets
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from contextlib import asynccontextmanager

from bson.objectid import ObjectId
from starlette.concurrency import run_in_threadpool

from database import connect_to_mongo, close_mongo_connection, get_db, get_previous_db
from auth import JWT_SECRET, hash_password, verify_password, create_access_token, get_current_user, require_admin

# Only these emails may register an admin account. Set ALLOWED_ADMIN_EMAILS in the
# environment; if it is missing, no one can register as admin (existing admins can
# still sign in).
ALLOWED_ADMIN_EMAILS = [
    e.strip().lower()
    for e in os.getenv("ALLOWED_ADMIN_EMAILS", "").split(",")
    if e.strip()
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongo()
    yield
    await close_mongo_connection()


app = FastAPI(
    title="BMM Admin API",
    description="Backend for BMM Admin Employee Management Portal with MongoDB",
    version="1.0.0",
    lifespan=lifespan,
)

# Allowed browser origins. In production set FRONTEND_ORIGINS to your Vercel URL,
# e.g. FRONTEND_ORIGINS="https://bmm-admin.vercel.app"
_default_origins = "http://localhost:5173,http://127.0.0.1:5173"
ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("FRONTEND_ORIGINS", _default_origins).split(",") if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Pydantic Models ──────────────────────────────────────────
class Employee(BaseModel):
    id: str
    name: str
    position: str
    email: str
    mobileNumber: str
    gender: str
    dateOfBirth: str
    joiningDate: str
    address: str
    village: Optional[str] = "N/A"
    mandal: Optional[str] = "N/A"
    district: Optional[str] = "N/A"
    profile_picture: Optional[str] = None


class EmployeeWrite(BaseModel):
    """Payload accepted from the Employee Management add/edit form."""
    name: Optional[str] = None
    role: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    email: Optional[str] = None
    gender: Optional[str] = None
    dateOfBirth: Optional[str] = None
    joiningDate: Optional[str] = None
    village: Optional[str] = None
    mandal: Optional[str] = None
    district: Optional[str] = None


class NotificationBase(BaseModel):
    title: str
    message: str


class Notification(NotificationBase):
    id: str
    date: str
    isDeleted: bool = False


class LeaveStatusUpdate(BaseModel):
    status: str


class OTPRequest(BaseModel):
    name: str
    email: str


class ProfilePictureUpload(BaseModel):
    image_b64: str


class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    otp: str


class EmployeeRegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    phone: Optional[str] = ""
    role: Optional[str] = ""
    department: Optional[str] = ""
    location: Optional[str] = ""
    gender: Optional[str] = ""
    dateOfBirth: Optional[str] = ""


class LoginRequest(BaseModel):
    email: str
    password: str


# Password policy: upper, lower, digit, special char, min 8, no spaces
_PW_RE = re.compile(r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$")


def _valid_password(pw: str) -> bool:
    return bool(_PW_RE.match(pw)) and " " not in pw


# ─── In-Memory Fallback (used only when the DB is unreachable) ─
mock_employees = {
    "EMP001": Employee(
        id="EMP001",
        name="Venkatesh Rao",
        position="Field Coordinator",
        email="venkatesh.r@bmm.org",
        mobileNumber="+91 98765 43210",
        gender="Male",
        dateOfBirth="1990-05-15",
        joiningDate="2024-01-10",
        address="123 Gandhi Road, Village A, Mandal HQ",
        village="Village A",
        mandal="Mandal HQ",
    )
}


# ─── Helpers ──────────────────────────────────────────────────
def _map_employee(doc: dict, fallback_id: str = "") -> dict:
    emp_id = str(
        doc.get("employee_id")
        or doc.get("id")
        or doc.get("_id")
        or fallback_id
        or "Unknown"
    )
    position_str = (
        f"{doc.get('role', '')} {doc.get('department', '')}".strip()
        or doc.get("position", "Employee")
    )
    return {
        "id": emp_id,
        "name": doc.get("full_name", doc.get("name", "Unknown Name")),
        "position": position_str,
        "email": doc.get("email", "N/A"),
        "mobileNumber": doc.get("phone", doc.get("mobileNumber", "N/A")),
        "gender": doc.get("gender", "N/A"),
        "dateOfBirth": doc.get("date_of_birth", doc.get("dateOfBirth", "N/A")),
        "joiningDate": doc.get("joining_date", doc.get("joiningDate", "N/A")),
        "address": doc.get("address", doc.get("location", "N/A")),
        "village": doc.get("village", "N/A"),
        "mandal": doc.get("mandal", "N/A"),
        "district": doc.get("district", "N/A"),
        "profile_picture": doc.get("profile_photo_b64", doc.get("profile_picture")),
    }


async def _find_employee_doc(db, employee_id: str):
    """Locate an employee document across the various id field names."""
    clean_id = employee_id.strip()
    for field in ("employee_id", "id", "empId", "employeeId"):
        doc = await db.employees.find_one({field: clean_id})
        if doc:
            return doc

    regex_id = re.compile(f"^{re.escape(clean_id)}$", re.IGNORECASE)
    for field in ("employee_id", "id", "empId", "employeeId"):
        doc = await db.employees.find_one({field: regex_id})
        if doc:
            return doc

    if len(clean_id) == 24:
        try:
            doc = await db.employees.find_one({"_id": ObjectId(clean_id)})
            if doc:
                return doc
        except Exception:
            pass
    return None


async def _next_employee_id(db) -> str:
    """Generate the next EMPxxx id based on existing documents."""
    max_num = 0
    async for doc in db.employees.find({}, {"employee_id": 1}):
        eid = str(doc.get("employee_id", ""))
        m = re.match(r"EMP0*(\d+)$", eid, re.IGNORECASE)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"EMP{max_num + 1:03d}"


# ─── Root ─────────────────────────────────────────────────────
@app.get("/")
def read_root():
    return {"message": "Welcome to the BMM Admin FastAPI Backend!"}


# ─── Auth / OTP ───────────────────────────────────────────────
# The server generates the one-time code, emails it, and stores only an HMAC of
# it. Registration must present the code. Codes are single-use, expire, allow a
# limited number of wrong guesses, and can be re-sent at most once a minute.
OTP_TTL = timedelta(minutes=10)
OTP_RESEND_AFTER = timedelta(seconds=60)
OTP_MAX_ATTEMPTS = 5
OTP_SENT_MESSAGE = "If this email is authorized, a verification code has been sent."


def _utcnow() -> datetime:
    # Naive UTC, matching how MongoDB returns datetimes and how TTL indexes compare.
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _otp_digest(email: str, code: str) -> str:
    return hmac.new(JWT_SECRET.encode(), f"{email}:{code}".encode(), hashlib.sha256).hexdigest()


def _send_otp_mail(sender_email: str, sender_password: str, to_email: str, name: str, code: str) -> None:
    msg = MIMEMultipart()
    msg["From"] = f"BMM Admin Portal <{sender_email}>"
    msg["To"] = to_email
    msg["Subject"] = "BMM Admin - Your Verification Code"
    body = (
        f"Hello {name},\n\n"
        f"Your 6-digit verification code is: {code}\n"
        f"It expires in {int(OTP_TTL.total_seconds() // 60)} minutes.\n\n"
        "If you did not request this, please ignore this email.\n\n"
        "Best regards,\nBMM System Administrator\n"
    )
    msg.attach(MIMEText(body, "plain"))
    with smtplib.SMTP("smtp.gmail.com", 587, timeout=20) as server:
        server.starttls()
        server.login(sender_email, sender_password)
        server.send_message(msg)


@app.post("/api/auth/send-otp")
async def send_otp_email(request: OTPRequest):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    email = request.email.strip().lower()
    # Same answer for unknown emails, so the endpoint can't be used to discover
    # the admin allowlist or to send mail to arbitrary addresses.
    if email not in ALLOWED_ADMIN_EMAILS:
        return {"success": True, "message": OTP_SENT_MESSAGE}

    sender_email = os.getenv("SMTP_SENDER_EMAIL")
    sender_password = os.getenv("SMTP_SENDER_PASSWORD")
    if not sender_email or not sender_password:
        raise HTTPException(status_code=500, detail="Email sending is not configured on the server.")

    now = _utcnow()
    previous = await db.otp_codes.find_one({"email": email})
    if previous and now - previous["created_at"] < OTP_RESEND_AFTER:
        raise HTTPException(status_code=429, detail="Please wait a minute before requesting another code.")

    code = f"{secrets.randbelow(1_000_000):06d}"
    await db.otp_codes.create_index("expires_at", expireAfterSeconds=0)
    await db.otp_codes.update_one(
        {"email": email},
        {"$set": {
            "code_hash": _otp_digest(email, code),
            "created_at": now,
            "expires_at": now + OTP_TTL,
            "attempts": 0,
        }},
        upsert=True,
    )

    try:
        await run_in_threadpool(_send_otp_mail, sender_email, sender_password, email, request.name.strip(), code)
    except Exception as e:
        await db.otp_codes.delete_one({"email": email})
        print(f"SMTP Error: {e}")
        raise HTTPException(status_code=502, detail="Could not send the verification email. Please try again.")

    return {"success": True, "message": OTP_SENT_MESSAGE}


async def _consume_otp(db, email: str, code: str) -> None:
    """Raise HTTPException unless `code` is the current, unexpired code for `email`.
    A correct code is deleted so it cannot be reused."""
    record = await db.otp_codes.find_one({"email": email})
    if not record or record["expires_at"] < _utcnow():
        raise HTTPException(status_code=400, detail="The verification code has expired or was not requested. Request a new code.")
    if record.get("attempts", 0) >= OTP_MAX_ATTEMPTS:
        await db.otp_codes.delete_one({"email": email})
        raise HTTPException(status_code=429, detail="Too many incorrect codes. Request a new code.")
    if not hmac.compare_digest(record["code_hash"], _otp_digest(email, code.strip())):
        await db.otp_codes.update_one({"email": email}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=400, detail="Incorrect verification code.")
    await db.otp_codes.delete_one({"email": email})


# ─── Auth: Register / Login ───────────────────────────────────
@app.post("/api/auth/register")
async def register(body: RegisterRequest):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    email = body.email.strip().lower()
    if email not in ALLOWED_ADMIN_EMAILS:
        raise HTTPException(
            status_code=403,
            detail="Unauthorized: Only authorized admin emails can create an account.",
        )
    if not _valid_password(body.password):
        raise HTTPException(
            status_code=400,
            detail="Password must be 8+ chars with upper, lower, number, special character, and no spaces.",
        )

    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    await _consume_otp(db, email, body.otp)

    doc = {
        "name": body.name.strip(),
        "email": email,
        "password_hash": hash_password(body.password),
        "role": "admin",
        "status": "active",
        "created_at": datetime.now(),
    }
    await db.users.insert_one(doc)
    return {"message": "Account created successfully. You can now sign in."}


@app.post("/api/auth/register-employee")
async def register_employee(body: EmployeeRegisterRequest):
    """Open self-signup for employees. Account is created as 'pending' and
    requires admin approval before it can log in."""
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    email = body.email.strip().lower()
    if not _valid_password(body.password):
        raise HTTPException(
            status_code=400,
            detail="Password must be 8+ chars with upper, lower, number, special character, and no spaces.",
        )
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    doc = {
        "name": body.name.strip(),
        "email": email,
        "password_hash": hash_password(body.password),
        "role": "employee",
        "status": "pending",
        "employee_id": None,
        # details captured at signup, used to create the employee record on approval
        "details": {
            "phone": body.phone or "",
            "role": body.role or "",
            "department": body.department or "",
            "location": body.location or "",
            "gender": body.gender or "",
            "dateOfBirth": body.dateOfBirth or "",
        },
        "created_at": datetime.now(),
    }
    await db.users.insert_one(doc)
    return {"message": "Signup received. Your account is pending admin approval."}


@app.post("/api/auth/login")
async def login(body: LoginRequest):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    email = body.email.strip().lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    role = user.get("role", "admin")
    status_val = user.get("status", "active")

    if role == "employee" and status_val != "active":
        if status_val == "pending":
            raise HTTPException(status_code=403, detail="Your account is pending admin approval.")
        raise HTTPException(status_code=403, detail="Your account access has been declined.")

    token = create_access_token(
        subject=email,
        extra={
            "name": user.get("name", ""),
            "role": role,
            "employee_id": user.get("employee_id"),
        },
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "email": email,
            "name": user.get("name", ""),
            "role": role,
            "employeeId": user.get("employee_id"),
        },
    }


@app.get("/api/auth/me")
async def get_me(user: dict = Depends(get_current_user)):
    return {
        "email": user.get("sub"),
        "name": user.get("name", ""),
        "role": user.get("role", "admin"),
        "employeeId": user.get("employee_id"),
    }


# ─── Admin: approve / reject employee signups ─────────────────
def _map_pending_user(u: dict) -> dict:
    d = u.get("details", {}) or {}
    return {
        "id": str(u["_id"]),
        "name": u.get("name", ""),
        "email": u.get("email", ""),
        "status": u.get("status", "pending"),
        "phone": d.get("phone", ""),
        "role": d.get("role", ""),
        "department": d.get("department", ""),
        "location": d.get("location", ""),
        "createdAt": u.get("created_at").strftime("%Y-%m-%d %H:%M")
        if isinstance(u.get("created_at"), datetime) else "",
    }


@app.get("/api/admin/pending-users")
async def list_pending_users(_admin: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return []
    cursor = db.users.find({"role": "employee", "status": "pending"}).sort("created_at", -1)
    return [_map_pending_user(u) async for u in cursor]


@app.post("/api/admin/users/{user_id}/approve")
async def approve_user(user_id: str, _admin: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user id")

    user = await db.users.find_one({"_id": oid})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.get("employee_id"):
        return {"message": "Already approved", "employeeId": user["employee_id"]}

    # Create the employee record from the signup details
    d = user.get("details", {}) or {}
    new_id = await _next_employee_id(db)
    emp_doc = {
        "employee_id": new_id,
        "full_name": user.get("name", "Unknown"),
        "email": user.get("email", "N/A"),
        "role": d.get("role", ""),
        "department": d.get("department", ""),
        "phone": d.get("phone", "N/A"),
        "address": d.get("location", "N/A"),
        "gender": d.get("gender", "N/A"),
        "date_of_birth": d.get("dateOfBirth", "N/A"),
        "joining_date": datetime.now().strftime("%Y-%m-%d"),
        "created_at": datetime.now(),
    }
    await db.employees.insert_one(emp_doc)
    await db.users.update_one(
        {"_id": oid}, {"$set": {"status": "active", "employee_id": new_id}}
    )
    return {"message": "Employee approved", "employeeId": new_id}


@app.post("/api/admin/users/{user_id}/reject")
async def reject_user(user_id: str, _admin: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user id")
    result = await db.users.update_one({"_id": oid}, {"$set": {"status": "rejected"}})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    return {"message": "Signup rejected"}


# ─── Employee self-service (own data only) ────────────────────
def _require_employee_id(user: dict) -> str:
    emp_id = user.get("employee_id")
    if not emp_id:
        raise HTTPException(status_code=403, detail="No employee record linked to this account.")
    return emp_id


@app.get("/api/me/profile", response_model=Employee)
async def my_profile(user: dict = Depends(get_current_user)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    emp_id = _require_employee_id(user)
    doc = await _find_employee_doc(db, emp_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Employee record not found")
    return Employee(**_map_employee(doc, fallback_id=emp_id))


@app.get("/api/me/attendance")
async def my_attendance(user: dict = Depends(get_current_user)):
    db = get_previous_db()
    if db is None:
        return []
    emp_id = _require_employee_id(user)
    cursor = db.attendance.find({"employee_id": emp_id}).sort("login_date", -1).limit(90)
    return [_map_attendance(att) async for att in cursor]


@app.get("/api/me/updates")
async def my_updates(user: dict = Depends(get_current_user)):
    db = get_previous_db()
    if db is None:
        return []
    emp_id = _require_employee_id(user)
    cursor = db.daily_updates.find({"employee_id": emp_id}).sort("created_at", -1)
    updates = []
    async for doc in cursor:
        created = doc.get("created_at", "")
        date_str = created.strftime("%Y-%m-%d") if isinstance(created, datetime) else str(created)[:10]
        updates.append({
            "id": str(doc["_id"]),
            "date": date_str,
            "description": doc.get("notes", ""),
            "imageUrl": (doc.get("images") or [""])[0] if doc.get("images") else "",
        })
    return updates


class MyUpdateCreate(BaseModel):
    description: str
    imageUrl: Optional[str] = ""


@app.post("/api/me/updates")
async def create_my_update(body: MyUpdateCreate, user: dict = Depends(get_current_user)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    emp_id = _require_employee_id(user)
    doc = {
        "employee_id": emp_id,
        "notes": body.description,
        "images": [body.imageUrl] if body.imageUrl else [],
        "created_at": datetime.now(),
    }
    result = await db.daily_updates.insert_one(doc)
    return {
        "id": str(result.inserted_id),
        "date": doc["created_at"].strftime("%Y-%m-%d"),
        "description": body.description,
        "imageUrl": body.imageUrl or "",
    }


@app.get("/api/me/leaves")
async def my_leaves(user: dict = Depends(get_current_user)):
    db = get_previous_db()
    if db is None:
        return []
    emp_id = _require_employee_id(user)
    cursor = db.leaves.find({"employee_id": emp_id}).sort("created_at", -1)
    return [_map_leave(doc) async for doc in cursor]


class MyLeaveCreate(BaseModel):
    type: str
    startDate: str
    endDate: str
    reason: Optional[str] = ""


@app.post("/api/me/leaves")
async def create_my_leave(body: MyLeaveCreate, user: dict = Depends(get_current_user)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    emp_id = _require_employee_id(user)
    doc = {
        "employee_id": emp_id,
        "leave_type": body.type,
        "start_date": body.startDate,
        "end_date": body.endDate,
        "reason": body.reason or "",
        "status": "Pending",
        "created_at": datetime.now(),
    }
    result = await db.leaves.insert_one(doc)
    return _map_leave({**doc, "_id": result.inserted_id})


# ─── Employee Endpoints ───────────────────────────────────────
@app.get("/api/employees", response_model=List[Employee])
async def get_all_employees(_user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return list(mock_employees.values())

    employees = []
    async for doc in db.employees.find({}):
        try:
            employees.append(Employee(**_map_employee(doc)))
        except Exception as e:
            print(f"Skipping employee due to validation error: {e}")
    return employees


@app.get("/api/employees/{employee_id}", response_model=Employee)
async def get_employee(employee_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        if employee_id not in mock_employees:
            raise HTTPException(status_code=404, detail="Employee not found")
        return mock_employees[employee_id]

    doc = await _find_employee_doc(db, employee_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Employee {employee_id} not found in database")
    return Employee(**_map_employee(doc, fallback_id=employee_id))


@app.post("/api/employees", response_model=Employee)
async def create_employee(body: EmployeeWrite, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    new_id = await _next_employee_id(db)
    doc = {
        "employee_id": new_id,
        "full_name": body.name or "Unknown",
        "role": body.role or "",
        "department": body.department or "",
        "phone": body.phone or "N/A",
        "address": body.location or "N/A",
        "email": body.email or "N/A",
        "gender": body.gender or "N/A",
        "date_of_birth": body.dateOfBirth or "N/A",
        "joining_date": body.joiningDate or datetime.now().strftime("%Y-%m-%d"),
        "village": body.village or "N/A",
        "mandal": body.mandal or "N/A",
        "district": body.district or "N/A",
        "created_at": datetime.now(),
    }
    await db.employees.insert_one(doc)
    return Employee(**_map_employee(doc))


@app.put("/api/employees/{employee_id}", response_model=Employee)
async def update_employee(employee_id: str, body: EmployeeWrite, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    doc = await _find_employee_doc(db, employee_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Employee not found")

    field_map = {
        "name": "full_name",
        "role": "role",
        "department": "department",
        "phone": "phone",
        "location": "address",
        "email": "email",
        "gender": "gender",
        "dateOfBirth": "date_of_birth",
        "joiningDate": "joining_date",
        "village": "village",
        "mandal": "mandal",
        "district": "district",
    }
    update = {}
    payload = body.model_dump()
    for api_field, db_field in field_map.items():
        val = payload.get(api_field)
        if val is not None:
            update[db_field] = val

    if update:
        await db.employees.update_one({"_id": doc["_id"]}, {"$set": update})

    fresh = await db.employees.find_one({"_id": doc["_id"]})
    return Employee(**_map_employee(fresh, fallback_id=employee_id))


@app.delete("/api/employees/{employee_id}")
async def delete_employee(employee_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    doc = await _find_employee_doc(db, employee_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Employee not found")

    await db.employees.delete_one({"_id": doc["_id"]})
    return {"message": f"Employee {employee_id} deleted"}


class WorkInfo(BaseModel):
    head: Optional[str] = ""
    donorName: Optional[str] = ""
    department: Optional[str] = ""
    targetVillages: Optional[str] = ""
    targetMandal: Optional[str] = ""
    targets: Optional[str] = ""


_WORK_DEFAULTS = {
    "head": "",
    "donorName": "",
    "department": "",
    "targetVillages": "",
    "targetMandal": "",
    "targets": "",
}


@app.get("/api/employees/{employee_id}/work-info")
async def get_work_info(employee_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return _WORK_DEFAULTS
    doc = await _find_employee_doc(db, employee_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Employee not found")
    return {**_WORK_DEFAULTS, **(doc.get("work_info") or {})}


@app.put("/api/employees/{employee_id}/work-info")
async def update_work_info(employee_id: str, body: WorkInfo, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    doc = await _find_employee_doc(db, employee_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Employee not found")
    await db.employees.update_one({"_id": doc["_id"]}, {"$set": {"work_info": body.model_dump()}})
    return body.model_dump()


@app.post("/api/employees/{employee_id}/profile-picture")
async def upload_profile_picture(employee_id: str, payload: ProfilePictureUpload, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")

    doc = await _find_employee_doc(db, employee_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Employee not found")

    result = await db.employees.update_one(
        {"_id": doc["_id"]},
        {"$set": {
            "profile_picture": payload.image_b64,
            "profile_photo_b64": payload.image_b64,
        }},
    )
    if result.modified_count == 1:
        return {"message": "Profile picture updated successfully"}
    return {"message": "Profile picture remained the same"}


# ─── Attendance ───────────────────────────────────────────────
def _map_attendance(att: dict) -> dict:
    check_out = att.get("logout_time")
    if not check_out or str(check_out).lower() == "none":
        check_out = "N/A"
    return {
        "date": att.get("login_date", att.get("date", "N/A")),
        "status": att.get("attendance_status", "Present"),
        "checkIn": att.get("login_time", "N/A"),
        "checkOut": check_out,
        "hrs": att.get("hrs", "N/A"),
        "start": att.get("full_address", att.get("start", "N/A")),
        "end": att.get("logout_full_address", att.get("end", "N/A")),
    }


@app.get("/api/employees/{employee_id}/attendance")
async def get_employee_attendance(employee_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return []
    cursor = db.attendance.find({"employee_id": employee_id}).sort("login_date", -1).limit(90)
    return [_map_attendance(att) async for att in cursor]


@app.get("/api/attendance")
async def get_all_attendance(_user: dict = Depends(require_admin)):
    """Global attendance list for the Attendance Tracking page."""
    db = get_previous_db()
    if db is None:
        return []

    # Cache employee names to avoid repeated lookups
    name_cache = {}
    async for emp in db.employees.find({}, {"employee_id": 1, "full_name": 1, "name": 1, "profile_photo_b64": 1}):
        eid = str(emp.get("employee_id", ""))
        name_cache[eid] = {
            "name": emp.get("full_name", emp.get("name", eid)),
            "photo": emp.get("profile_photo_b64", ""),
        }

    records = []
    cursor = db.attendance.find({}).sort("login_date", -1).limit(200)
    async for att in cursor:
        eid = str(att.get("employee_id", ""))
        info = name_cache.get(eid, {"name": eid, "photo": ""})
        login_lat = att.get("login_lat")
        login_lng = att.get("login_lng")
        login_loc = None
        if login_lat is not None and login_lng is not None:
            login_loc = {"lat": login_lat, "lng": login_lng, "address": att.get("full_address", "N/A")}
        elif att.get("full_address"):
            login_loc = {"lat": None, "lng": None, "address": att.get("full_address")}
        records.append({
            "id": str(att.get("_id")),
            "empName": info["name"],
            "empId": eid,
            "loginTime": att.get("login_time", "--"),
            "logoutTime": att.get("logout_time", "--"),
            "status": att.get("attendance_status", "Present"),
            "selfie": info["photo"],
            "loginLoc": login_loc,
            "logoutLoc": {"address": att.get("logout_full_address", "N/A")} if att.get("logout_full_address") else None,
        })
    return records


# ─── Daily Updates ────────────────────────────────────────────
class DailyUpdateCreate(BaseModel):
    description: str
    imageUrl: Optional[str] = ""


@app.get("/api/employees/{employee_id}/updates")
async def get_employee_updates(employee_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return []
    cursor = db.daily_updates.find(
        {"$or": [{"employee_id": employee_id}, {"id": employee_id}]}
    ).sort("created_at", -1)
    updates = []
    async for doc in cursor:
        created = doc.get("created_at", "")
        date_str = created.strftime("%Y-%m-%d") if isinstance(created, datetime) else str(created)[:10]
        updates.append({
            "id": str(doc["_id"]),
            "date": date_str,
            "description": doc.get("notes", ""),
            "imageUrl": (doc.get("images") or [""])[0] if doc.get("images") else "",
        })
    return updates


@app.post("/api/employees/{employee_id}/updates")
async def create_employee_update(employee_id: str, body: DailyUpdateCreate, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    doc = {
        "employee_id": employee_id,
        "notes": body.description,
        "images": [body.imageUrl] if body.imageUrl else [],
        "created_at": datetime.now(),
    }
    result = await db.daily_updates.insert_one(doc)
    return {
        "id": str(result.inserted_id),
        "date": doc["created_at"].strftime("%Y-%m-%d"),
        "description": body.description,
        "imageUrl": body.imageUrl or "",
    }


@app.delete("/api/updates/{update_id}")
async def delete_employee_update(update_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(update_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid update id")
    result = await db.daily_updates.delete_one({"_id": oid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Update not found")
    return {"message": "Update deleted"}


# ─── Activities ───────────────────────────────────────────────
class ActivityCreate(BaseModel):
    title: Optional[str] = ""
    description: str


@app.get("/api/employees/{employee_id}/activities")
async def get_employee_activities(employee_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return []
    cursor = db.activities.find(
        {"$or": [{"employee_id": employee_id}, {"id": employee_id}]}
    ).sort("created_at", -1)
    activities = []
    async for doc in cursor:
        created = doc.get("created_at", "")
        date_str = created.strftime("%Y-%m-%d") if isinstance(created, datetime) else str(created)[:10]
        activities.append({
            "id": str(doc["_id"]),
            "date": date_str,
            "title": doc.get("title", ""),
            "description": doc.get("description", doc.get("notes", "")),
        })
    return activities


@app.post("/api/employees/{employee_id}/activities")
async def create_employee_activity(employee_id: str, body: ActivityCreate, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    doc = {
        "employee_id": employee_id,
        "title": body.title or "",
        "description": body.description,
        "created_at": datetime.now(),
    }
    result = await db.activities.insert_one(doc)
    return {
        "id": str(result.inserted_id),
        "date": doc["created_at"].strftime("%Y-%m-%d"),
        "title": body.title or "",
        "description": body.description,
    }


@app.delete("/api/activities/{activity_id}")
async def delete_employee_activity(activity_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(activity_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid activity id")
    result = await db.activities.delete_one({"_id": oid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Activity not found")
    return {"message": "Activity deleted"}


# ─── Leaves ───────────────────────────────────────────────────
def _map_leave(doc: dict, emp_name: str = "") -> dict:
    created = doc.get("created_at", "")
    date_str = created.strftime("%Y-%m-%d") if isinstance(created, datetime) else str(created)[:10]
    return {
        "id": str(doc["_id"]),
        "employeeId": str(doc.get("employee_id", "")),
        "employeeName": emp_name or str(doc.get("employee_id", "")),
        "type": doc.get("leave_type", "Leave"),
        "startDate": str(doc.get("start_date", doc.get("leave_date", date_str)))[:10],
        "endDate": str(doc.get("end_date", doc.get("leave_date", date_str)))[:10],
        "reason": doc.get("reason", ""),
        "status": doc.get("status", "Pending"),
    }


@app.get("/api/employees/{employee_id}/leaves")
async def get_employee_leaves(employee_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return []
    cursor = db.leaves.find(
        {"$or": [{"employee_id": employee_id}, {"id": employee_id}]}
    ).sort("created_at", -1)
    return [_map_leave(doc) async for doc in cursor]


@app.get("/api/leaves")
async def get_all_leaves(_user: dict = Depends(require_admin)):
    """Global leave list for the Leave Management page."""
    db = get_previous_db()
    if db is None:
        return []

    name_cache = {}
    async for emp in db.employees.find({}, {"employee_id": 1, "full_name": 1, "name": 1}):
        eid = str(emp.get("employee_id", ""))
        name_cache[eid] = emp.get("full_name", emp.get("name", eid))

    leaves = []
    async for doc in db.leaves.find({}).sort("created_at", -1):
        eid = str(doc.get("employee_id", ""))
        leaves.append(_map_leave(doc, name_cache.get(eid, eid)))
    return leaves


@app.put("/api/leaves/{leave_id}")
async def update_leave_status(leave_id: str, body: LeaveStatusUpdate, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(leave_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid leave id")

    result = await db.leaves.update_one({"_id": oid}, {"$set": {"status": body.status}})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Leave request not found")
    return {"message": f"Leave {leave_id} marked {body.status}"}


# ─── Dashboard Stats ──────────────────────────────────────────
@app.get("/api/dashboard/stats")
async def dashboard_stats(_user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return {
            "totalEmployees": 0,
            "presentToday": 0,
            "activeLocations": 0,
            "recentActivity": [],
        }

    total = await db.employees.count_documents({})
    today = datetime.now().strftime("%Y-%m-%d")
    present = await db.attendance.count_documents({"login_date": today})

    districts = await db.employees.distinct("district")
    active_locations = len([d for d in districts if d and d != "N/A"])

    # Build recent activity from the most recent activities + daily updates
    recent = []
    async for doc in db.activities.find({}).sort("created_at", -1).limit(3):
        created = doc.get("created_at", "")
        recent.append({
            "action": doc.get("title") or doc.get("description", "Activity logged"),
            "time": created.strftime("%b %d, %I:%M %p") if isinstance(created, datetime) else str(created)[:16],
            "type": "system",
        })
    async for doc in db.attendance.find({}).sort("login_date", -1).limit(3):
        recent.append({
            "action": f"Attendance recorded for {doc.get('employee_id', 'employee')}",
            "time": str(doc.get("login_date", "")),
            "type": "attendance",
        })

    return {
        "totalEmployees": total,
        "presentToday": present,
        "activeLocations": active_locations,
        "recentActivity": recent[:6],
    }


# ─── Notifications (persisted in MongoDB) ─────────────────────
def _map_notification(doc: dict) -> dict:
    created = doc.get("created_at", "")
    date_str = (
        created.strftime("%b %d, %Y, %I:%M %p")
        if isinstance(created, datetime)
        else str(doc.get("date", created))
    )
    return {
        "id": str(doc["_id"]),
        "title": doc.get("title", ""),
        "message": doc.get("message", ""),
        "date": date_str,
        "isDeleted": doc.get("isDeleted", False),
    }


@app.get("/api/notifications")
async def get_notifications(include_deleted: bool = False, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        return []
    query = {} if include_deleted else {"isDeleted": {"$ne": True}}
    return [_map_notification(doc) async for doc in db.notifications.find(query).sort("created_at", -1)]


@app.post("/api/notifications")
async def create_notification(notif: NotificationBase, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    doc = {
        "title": notif.title,
        "message": notif.message,
        "created_at": datetime.now(),
        "isDeleted": False,
    }
    result = await db.notifications.insert_one(doc)
    doc["_id"] = result.inserted_id
    return _map_notification(doc)


@app.put("/api/notifications/{notif_id}")
async def edit_notification(notif_id: str, notif: NotificationBase, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(notif_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid notification id")
    result = await db.notifications.update_one(
        {"_id": oid}, {"$set": {"title": notif.title, "message": notif.message}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Notification not found")
    fresh = await db.notifications.find_one({"_id": oid})
    return _map_notification(fresh)


@app.delete("/api/notifications/{notif_id}")
async def delete_notification(notif_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(notif_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid notification id")
    result = await db.notifications.update_one({"_id": oid}, {"$set": {"isDeleted": True}})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Notification not found")
    return {"message": "Notification soft-deleted"}


@app.post("/api/notifications/{notif_id}/undo")
async def undo_delete_notification(notif_id: str, _user: dict = Depends(require_admin)):
    db = get_previous_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Database connection not active")
    try:
        oid = ObjectId(notif_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid notification id")
    await db.notifications.update_one({"_id": oid}, {"$set": {"isDeleted": False}})
    return {"message": "Notification restored"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
