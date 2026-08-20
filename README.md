# Dynamic Form Collection Platform

A production-grade, secure, dynamic form builder and response collection platform built with a **FastAPI backend** (Python + Firebase Admin SDK) and a **React SPA frontend** (Vite + Tailwind CSS + Firebase Auth).

---

## 🏛️ Architecture Overview

```
 ┌─────────────────────────────────────────────────────────────┐
 │                      React SPA (Vite)                       │
 │        (Firebase Auth Client SDK - ID Tokens Only)          │
 └──────────────┬───────────────────────────────▲──────────────┘
                │ HTTPS (Bearer Token)          │ JSON / Files
                ▼                               │
 ┌──────────────────────────────────────────────┴──────────────┐
 │                      FastAPI Backend                        │
 │     (Enforces Roles, Validates Schemas, Rate Limits)        │
 └──────────────────────────────┬──────────────────────────────┘
                                │ Admin SDK
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │                   Google Cloud Firestore                    │
 │               (Mode: Production / Private)                  │
 └─────────────────────────────────────────────────────────────┘
```

### Key Architectural Boundaries
- **Zero Frontend Firestore Access**: The React frontend **never** imports the Cloud Firestore SDK and holds no database credentials. All reads, writes, schema modifications, exports, and collaborator updates are mediated exclusively through the FastAPI backend.
- **Strict Role-Based Access Control**: Project permissions follow a strict hierarchy (**Owner > Editor > Viewer**). Submissions are independent of project membership (any logged-in user can submit to an active form).
- **Public vs. Authenticated Submissions**: Anonymous submissions (`POST /v1/public/projects/{id}/submit`) always record `respondentId: null` and are rate-limited. Authenticated submissions (`POST /v1/projects/{id}/submit`) record the verified Firebase caller UID.
- **Atomic Operations**: Schema updates atomically increment `schemaVersion` in a Firestore transaction. Collaborator additions and role modifications use transactions to prevent race conditions and protect the last remaining owner.

---

## 📁 Repository Structure

```
project-root/
├── firebase.json                     # Firebase deployment configuration for indexes
├── firestore.indexes.json             # Firestore composite indexes definition
├── .firebaserc                       # Firebase project configuration
├── README.md                         # This documentation
├── backend/
│   ├── main.py                       # FastAPI entrypoint, CORS, global exception handler
│   ├── firebase_init.py              # Firebase Admin SDK & Firestore client init
│   ├── dependencies.py               # Auth token verification & require_role dependency
│   ├── crud.py                       # Firestore queries, atomic schema/collaborator transactions
│   ├── models.py                     # Pydantic request/response models with extra="forbid"
│   ├── limits.py                     # System constants (MAX_*, limits, page size bounds)
│   ├── routes/
│   │   ├── __init__.py
│   │   ├── projects.py               # Project CRUD, schema updates, collaborators, user search
│   │   ├── submissions.py            # Authenticated submit, pagination, hard delete, export
│   │   └── public.py                 # Anonymous project get & submit with rate limiting
│   ├── tests/
│   │   ├── __init__.py
│   │   └── test_core.py              # Pytest test suite (14 mandatory test cases)
│   ├── requirements.txt              # Backend dependencies
│   └── .env                          # Backend secret environment variables
└── frontend/
    ├── vercel.json                   # Vercel SPA route rewrite configuration
    ├── package.json                  # Frontend dependencies
    ├── vite.config.js                # Vite build configuration
    ├── index.html                    # HTML entrypoint
    ├── .env                          # Frontend public environment variables
    └── src/
        ├── main.jsx                  # React DOM root
        ├── App.jsx                   # React Router layout and route definitions
        ├── index.css                 # Tailwind CSS directives & theme tokens
        ├── firebase.js               # Firebase Auth initialization (Auth ONLY)
        ├── contexts/
        │   └── AuthContext.jsx       # Auth state, login, register, logout, token refresh
        ├── api/
        │   └── client.js             # Centralized API client with machine error dispatch
        ├── components/
        │   ├── Navbar.jsx            # Top navigation header with user profile
        │   ├── PrivateRoute.jsx      # Route guard redirecting unauthenticated users
        │   ├── AlertNotice.jsx       # Dismissible status & error banner component
        │   └── FieldEditor.jsx       # Visual form question builder with type controls
        └── pages/
            ├── Login.jsx             # Email/Password sign-in
            ├── Register.jsx          # Email/Password registration
            ├── Dashboard.jsx         # Project list with role badges & creation modal
            ├── FormBuilder.jsx       # Schema editor, reordering, and live preview
            ├── FormViewer.jsx        # Authenticated form respondent view
            ├── PublicFormPage.jsx    # Standalone anonymous form respondent view
            ├── SubmissionsTable.jsx  # Paginated data table with CSV/Excel export
            └── CollaboratorManagement.jsx # User email search & role assignments
```

---

## ⚙️ Environment Variables

### 1. Backend Configuration (`backend/.env` - Secret)
```ini
FIREBASE_PROJECT_ID=form-collection-platform
FIREBASE_CREDENTIALS={"type":"service_account","project_id":"form-collection-platform","private_key_id":"...","private_key":"...","client_email":"..."}
CORS_ORIGINS=http://localhost:5173,http://localhost:3000,https://your-vercel-app.vercel.app
```

### 2. Frontend Configuration (`frontend/.env` - Public)
```ini
VITE_FIREBASE_API_KEY=AIzaSyA0Aqk2lh6jlldYazkGHNgrTQ49Ce7GN58
VITE_FIREBASE_AUTH_DOMAIN=form-collection-platform.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=form-collection-platform
VITE_FIREBASE_STORAGE_BUCKET=form-collection-platform.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=750171433041
VITE_FIREBASE_APP_ID=1:750171433041:web:097bf046eaee6b14fef070
VITE_FIREBASE_MEASUREMENT_ID=G-5SN2BCFPNB
VITE_API_BASE_URL=http://localhost:8000
```

---

## 🚀 Local Development Setup

### Prerequisites
- Python 3.11+
- Node.js 18+ & npm 9+
- Firebase CLI (`npm install -g firebase-tools`)

### Backend Setup
1. Open a terminal in `backend/`:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```
2. Start the FastAPI development server:
   ```bash
   uvicorn main:app --reload --port 8000
   ```
3. Run the automated test suite:
   ```bash
   pytest tests/test_core.py -v
   ```

### Frontend Setup
1. Open a terminal in `frontend/`:
   ```bash
   cd frontend
   npm install
   ```
2. Start the Vite development server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:5173` in your browser.

---

## 📋 API Contract Reference

### Standard Error Shape
```json
{
  "error": "human-readable message",
  "code": "short_machine_code",
  "fields": [
    {"field": "q1", "message": "Required"}
  ]
}
```

### Error Codes
| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `invalid_request` | Generic malformed request or validation failure |
| 400 | `invalid_cursor` | Pagination cursor invalid, deleted, or wrong project |
| 401 | `unauthenticated` | Missing or invalid Firebase ID token |
| 403 | `forbidden` | Insufficient role on project |
| 403 | `not_project_owner` | User search invoked by non-owner |
| 404 | `not_found` | Project/submission not found, or project is inactive |
| 409 | `collaborator_exists` | Collaborator UID already present |
| 409 | `collaborator_limit` | Exceeds `MAX_COLLABORATORS` (100) |
| 409 | `last_owner` | Attempt to demote or remove the last remaining owner |
| 413 | `payload_too_large` | Submission bytes (>256KB) or export (>100k rows) exceeded |
| 422 | `invalid_submission` | Submission response content failed dynamic schema checks |
| 422 | `invalid_schema` | Schema definition failed structural validation checks |
| 429 | `rate_limited` | Public submit throttled (>5 requests/min/IP) |
| 500 | `internal_error` | Unexpected server failure |

### Route Matrix
| Method & Path | Auth | Role Required | Description |
|---|---|---|---|
| `GET /v1/projects` | Required | — | List caller's active projects |
| `POST /v1/projects` | Required | — | Create project (caller becomes owner) |
| `GET /v1/projects/{id}` | Required | Viewer | Get project details |
| `PUT /v1/projects/{id}` | Required | Owner | Update title, description, or isPublic |
| `PUT /v1/projects/{id}/schema` | Required | Editor | Update form schema (increments schemaVersion) |
| `DELETE /v1/projects/{id}` | Required | Owner | Soft delete project (`isActive: false`) |
| `GET /v1/projects/{id}/collaborators` | Required | Viewer | List collaborators |
| `GET /v1/users/search?email=` | Required | Owner (Any) | Search registered users by exact email |
| `POST /v1/projects/{id}/collaborators` | Required | Owner | Add collaborator with role |
| `PUT /v1/projects/{id}/collaborators/{uid}` | Required | Owner | Update collaborator role |
| `DELETE /v1/projects/{id}/collaborators/{uid}` | Required | Owner | Remove collaborator |
| `POST /v1/projects/{id}/submit` | Required | — | Submit authenticated response |
| `GET /v1/projects/{id}/submissions` | Required | Viewer | List submissions (cursor-paginated, newest first) |
| `GET /v1/projects/{id}/submissions/{sub_id}` | Required | Viewer | Get single submission |
| `DELETE /v1/projects/{id}/submissions/{sub_id}` | Required | Editor | Hard delete submission |
| `GET /v1/projects/{id}/export?format=` | Required | Viewer | Export submissions (CSV or XLSX) |
| `GET /v1/public/projects/{id}` | None | — | Get public form definition |
| `POST /v1/public/projects/{id}/submit` | None | — | Submit anonymous response (5 req/min/IP) |
| `GET /health` | None | — | Render health check |

---

## 🚢 Deployment Guide

### Backend (Render)
1. Create a **Web Service** on Render connected to this repository.
2. Configure settings:
   - **Root Directory**: `backend`
   - **Environment**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path**: `/health`
3. Add Environment Variables:
   - `FIREBASE_PROJECT_ID`: `form-collection-platform`
   - `FIREBASE_CREDENTIALS`: *(Paste the full single-line JSON service account secret)*
   - `CORS_ORIGINS`: `http://localhost:5173,https://<your-vercel-app>.vercel.app`

### Frontend (Vercel)
1. Import project into Vercel.
2. Configure settings:
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add Environment Variables:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_MEASUREMENT_ID`
   - `VITE_API_BASE_URL`: `https://<your-render-backend-url>.onrender.com`
4. The included `vercel.json` ensures SPA client-side routes like `/projects/:id/builder` do not produce 404s on page refresh.

### Firestore Composite Indexes
Deploy indexes using the Firebase CLI:
```bash
firebase deploy --only firestore:indexes
```

---

## ⚠️ Known Phase 1 Limitations

1. **In-Memory Rate Limiting**: The public submission rate limiter operates in-memory per FastAPI worker/instance. On multi-instance setups, each instance maintains its own bucket.
2. **IP-Based Limiting**: Public submit throttling (5 req/min) evaluates by client IP, meaning users on shared corporate NATs or proxies share the same limit.
3. **No Unregistered Collaborator Invitations**: Users must sign in to the platform at least once to be discoverable in the collaborator search.
4. **No Idempotency Keys**: Duplicate submissions are permitted in Phase 1.
5. **No Schema Migration/Backfill**: If a form schema changes after submissions already exist, older submissions retain their original keys and stamped `schemaVersion`.
6. **Last-Write-Wins Concurrency**: Concurrent edits to project metadata or schemas operate on a last-write-wins basis without optimistic concurrency locks.
7. **Export Row Cap**: Submissions export is capped at `100,000` rows. Projects exceeding this limit return `413 payload_too_large`.
8. **Account Existence Discovery**: The owner-gated email search reveals whether a given email address has logged in to the application.
