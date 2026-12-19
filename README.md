# BMM Admin

A full-stack staff management portal. Administrators manage employees, review attendance with check-in selfies and GPS locations, approve leave and new sign-ups, and send notifications. Employees have their own portal for their profile, attendance, daily updates and leave requests.

**Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Leaflet · **Backend:** FastAPI, MongoDB (Motor), JWT · **Hosting:** Vercel, Render, MongoDB Atlas

## Features

**Admin portal**
- **Dashboard:** total employees, staff present today, active check-in locations and recent activity.
- **Employee management:** create, edit and remove employees, with work details, a profile picture, daily updates and an activity log for each person.
- **Attendance tracking:** daily records with the check-in selfie and the check-in location on a map.
- **Leave approvals:** review leave requests and approve or reject them.
- **Pending approvals:** employees who sign up themselves wait for an admin to approve or decline the account.
- **Notifications:** create, mark as read, delete, and undo a deletion.

**Employee portal**
- View their own profile and attendance history.
- Post daily work updates.
- Apply for leave and follow its status.

## Security

- Passwords are stored only as bcrypt hashes and must be at least 8 characters with upper and lower case, a number and a special character.
- Signing in issues a signed JWT that expires (12 hours by default).
- Every API route except sign-in and sign-up checks the token on the server, and admin routes also check the role. The frontend's route guards only control navigation.
- Only emails on a server-side allowlist can register an admin account, and only with a one-time code the server emails to that address. The server generates the code and stores only a hash of it; the code expires after 10 minutes, works once, allows 5 wrong attempts and can be re-sent once a minute.
- Employee self-sign-ups stay pending until an admin approves them.
- CORS is limited to the configured frontend origins. Secrets come from environment variables and are not committed.

**Known limitations**
- Tokens are kept in the browser's local storage.

## Architecture

```
React SPA (Vercel)  ──HTTPS + JWT──►  FastAPI (Render)  ──►  MongoDB Atlas
  admin + employee portals              /api/auth, /api/admin, /api/me,
                                        /api/employees, /api/attendance,
                                        /api/leaves, /api/notifications
```

Attendance records are read from the shared employee database. This app displays and reviews them; it does not create them.

## Project structure

| Path | Contents |
|---|---|
| `src/pages/` | One component per screen: dashboard, employees, attendance, leave, approvals, notifications, employee portal, sign-in and sign-up |
| `src/contexts/AuthContext.tsx` | Session state: token, current user and role |
| `src/lib/api.ts` | API client; attaches the token and reads `VITE_API_BASE` |
| `src/components/layout/` | Layout, sidebar and the role-aware route guard |
| `backend/app.py` | FastAPI app and all API routes |
| `backend/auth.py` | Password hashing, token creation and role checks |
| `backend/database.py` | MongoDB connection |
| `backend/seed_data.py` | Optional sample data for local development |
| `backend/tests/` | Tests for the sign-up code flow |

## Run locally

Requires Node.js 20 or later, Python 3.12 and a MongoDB instance (local or Atlas).

**Backend**

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate            # Windows; use .venv/bin/activate elsewhere
pip install -r requirements.txt
cp .env.example .env              # then fill in your own values
uvicorn app:app --reload --port 8000
```

**Frontend**

```bash
npm install
cp .env.example .env.local        # VITE_API_BASE=http://localhost:8000
npm run dev
```

Optional: `python backend/seed_data.py` loads sample data.

**Tests** (sign-up code flow; no database or email account needed):

```bash
cd backend
pip install pytest httpx
pytest
```

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_BASE` | frontend | Backend URL, without a trailing slash |
| `MONGODB_URL`, `PREVIOUS_MONGODB_URL` | backend | MongoDB connection strings |
| `DATABASE_NAME`, `PREVIOUS_DATABASE_NAME` | backend | Database names |
| `JWT_SECRET`, `JWT_EXPIRE_MINUTES` | backend | Token signing secret and lifetime |
| `ALLOWED_ADMIN_EMAILS` | backend | Comma-separated emails allowed to register as admin |
| `SMTP_SENDER_EMAIL`, `SMTP_SENDER_PASSWORD` | backend | Gmail account and app password that send sign-up codes (required for admin sign-up) |
| `FRONTEND_ORIGINS` | backend | Allowed CORS origins |

## Deployment

The backend deploys to Render from `render.yaml` and the frontend to Vercel from `vercel.json`. [DEPLOYMENT.md](DEPLOYMENT.md) has the step-by-step guide, including the order to deploy in and how to connect the two.
