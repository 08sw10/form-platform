# Vibe Coding Prompt: Dynamic Form Collection Platform — BACKEND (Phase 1)

Copy and paste everything below into your AI code editor (Cursor, Windsurf, Antigravity, Copilot, etc.) as a dedicated backend build task.

> **This is one of two paired prompts.** A separate `kobo_frontend_prompt.md` covers the React SPA. Both prompts share the exact same **API Contract Reference** section (routes, error codes, success codes, data shapes) — if you ever edit one, mirror the edit in the other, or the two AI sessions will drift out of sync with each other.

---

# Scope Discipline (read first)

This prompt defines **Phase 1 backend only** — a working, secure, deployable API. A "Phase 2 backlog" is listed at the bottom for features explicitly **out of scope**. Do not implement anything from it.

**On the "KoboToolbox-style" framing:** conceptual reference only — three field types, no offline mode, GPS, media, skip logic, or XLSForm support. If you find yourself about to add a feature not explicitly listed in this document, stop and don't.

Building a smaller, fully-correct system is the goal — not a large, half-working one.

---

# Role & Objective

You are an expert Python backend engineer. Build the FastAPI backend for a form-creation and data-collection platform: users create projects (forms), collaborate with role-based permissions, collect submissions, and export data as CSV/Excel.

- **Stack:** FastAPI + Firebase Admin SDK, deployed on **Render** (single deployment target — do not also target Cloud Run).
- **Database/Auth:** Firebase Firestore + Firebase Authentication. Authentication security (password storage, brute-force protection, token issuance) is entirely delegated to Firebase Auth — never implement your own password handling.
- **Critical rule:** This backend is the **only** thing that ever talks to Firestore. There is a separate React frontend (built from a paired prompt) that will call this API exclusively — it will never hold Firestore credentials or query Firestore directly. Every permission check therefore lives here, in this backend, not in the client.

---

# Data Models (Firestore Collections)

### `projects`
```json
{
  "projectId": "auto_id",
  "title": "string",
  "description": "string",
  "createdBy": "user_uid",
  "createdAt": "timestamp",
  "isActive": true,
  "isPublic": false,
  "schemaVersion": 1,
  "schema": {
    "fields": [
      {"id": "q1", "type": "text", "label": "What is your name?", "required": true},
      {"id": "q2", "type": "multiple_choice", "label": "Gender", "options": ["Male", "Female", "Other"]},
      {"id": "q3", "type": "rating", "label": "Satisfaction", "min": 1, "max": 5}
    ]
  },
  "collaborators": [
    {"uid": "user1", "role": "owner"},
    {"uid": "user2", "role": "editor"},
    {"uid": "user3", "role": "viewer"}
  ],
  "collaboratorUids": ["user1", "user2", "user3"]
}
```

- **`isPublic`** (default `false`, set explicitly by the owner) — **precise meaning:** this flag gates only the two anonymous `/public/...` routes. It does **not** restrict who among authenticated users can submit — any authenticated user, not just collaborators, may use the authenticated submit route regardless of `isPublic`. So: `isPublic: true` → anonymous *and* authenticated users can submit; `isPublic: false` → only authenticated users can submit (anonymous submission is blocked, but it is *not* restricted to collaborators only). Authenticated collaborators (viewer+) can always fetch a project via the authenticated routes regardless of `isPublic`.
- **`schemaVersion`** — starts at `1`. Every successful `PUT .../schema` increments it using Firestore's **atomic increment** (`firestore.Increment(1)`) inside a transaction — never "read current value, add 1, write it back" as two separate steps. **Precise semantics:** this is a counter of successful schema writes, not a deduplicated content hash. A submission's stamped `schemaVersion` tells you which revision *number* was current when it was created, but Phase 1 does not retain historical schema definitions — you cannot reconstruct what version 1 looked like once overwritten. Forward-looking hook for Phase 2, not full version history.
- **`collaborators` and `collaboratorUids` must always be written together, atomically, inside a Firestore transaction, on every add/remove/role-change.** Keep transaction callbacks side-effect-free — no emails, no external API calls inside them, since Firestore may retry a transaction callback on contention.
- **Concurrent metadata/schema edits:** Phase 1 uses last-write-wins for both `PUT /projects/{id}` and `PUT /projects/{id}/schema` — no optimistic-concurrency check. Accepted Phase 1 limitation; the atomic increment above only protects the version *counter*, not the content itself from being clobbered by concurrent editors.

### `submissions`
```json
{
  "submissionId": "auto_id",
  "projectId": "project_id",
  "respondentId": "user_uid_or_null",
  "schemaVersion": 1,
  "submittedAt": "timestamp",
  "responses": {"q1": "John", "q2": "Male", "q3": 4}
}
```

`submissionId`, `projectId`, `schemaVersion`, `submittedAt`, and `respondentId` are **server-controlled fields** — generated or derived by the backend on every submit, never accepted from the request body. **Enforce this at the model layer:** the submission request Pydantic model declares only `responses: dict` and sets `model_config = ConfigDict(extra="forbid")`, so a body containing e.g. `{"responses": {}, "respondentId": "attacker"}` is itself rejected (`422`/`400` — see error-code rules below) rather than silently ignored. Apply `extra="forbid"` to all other externally-facing request models too (project create/update, schema update, collaborator add/update). `createdBy` on project creation is always the caller's verified UID — never accepted from the request body.

**Respondent privacy, stated explicitly:** a submission via the public route always has `respondentId: null`. A submission via the authenticated route always has `respondentId` set to the caller's Firebase UID — it is not anonymous. Document this distinction in the README.

**Duplicate submissions are allowed** — no idempotency key or per-respondent limit in Phase 1. Document as a known limitation.

### `users`
```json
{"uid": "user_uid", "email": "user@example.com", "emailNormalized": "user@example.com", "displayName": "Alice"}
```

> Note: `schema.logic` (skip logic) is deliberately excluded from Phase 1. If a project owner edits the schema after submissions already exist, old submissions keep whatever response keys and `schemaVersion` they were saved with — no migration/backfill logic needed.

### Limits & Abuse Prevention

Define as named constants (e.g. `limits.py`) and enforce server-side:

```python
MAX_SCHEMA_FIELDS = 100
MAX_OPTIONS_PER_FIELD = 50
MAX_LABEL_LENGTH = 300
MAX_OPTION_LENGTH = 200
MAX_TITLE_LENGTH = 150
MAX_DESCRIPTION_LENGTH = 2000
MAX_COLLABORATORS = 100
MAX_SUBMISSION_BYTES = 256_000
MAX_TEXT_RESPONSE_LENGTH = 10_000
MAX_EXPORT_ROWS = 100_000
MIN_RATING_BOUND = 0
MAX_RATING_BOUND = 100
FIELD_ID_PATTERN = r"^[a-zA-Z0-9_]+$"   # no spaces/special chars — keeps Firestore field paths and CSV headers safe
DEFAULT_PAGE_SIZE = 20
MIN_PAGE_SIZE = 1
MAX_PAGE_SIZE = 100
```

> **Frontend alignment note:** the frontend prompt has its own copy of the *user-facing* subset of these limits (title/description max length, export row cap) for client-side character counters and warnings. If you change a number here, update it there too — the backend is the source of truth and always re-validates regardless of what the client shows.

`MAX_SUBMISSION_BYTES` is enforced at the application level — after FastAPI/Pydantic has parsed the body, compute its serialized size and reject with `413` if it exceeds the limit. Not a true request-level cutoff (the full body is still received first), which is fine at 256KB.

**Email normalization:** store both `email` (as-entered) and `emailNormalized` (`.strip().lower()`) on each `users/{uid}` doc, updated on every `get_current_user` upsert (create-**or-update** — refresh `email`/`displayName` from the token on every call, not just create-once). `GET /v1/users/search` matches against `emailNormalized` (also lowercasing/trimming the incoming query param).

---

# API Contract Reference

**⚠️ This entire section must be identical to the same section in `kobo_frontend_prompt.md`. If you change anything here — an error code, a status code, a route shape — update the frontend prompt to match.**

## Role Model

Roles form a strict hierarchy: **Owner > Editor > Viewer**. No separate "Respondent" collaborator role.

```python
ROLE_RANK = {"owner": 3, "editor": 2, "viewer": 1}

def has_min_role(project: dict, uid: str, min_role: str) -> bool:
    collab = next((c for c in project["collaborators"] if c["uid"] == uid), None)
    if not collab:
        return False
    return ROLE_RANK[collab["role"]] >= ROLE_RANK[min_role]
```

Implement as a FastAPI dependency `require_role(project_id, min_role="editor")`, used on every role-gated route. It fetches the project, checks the caller's UID against `collaborators`, and raises `403` if the check fails. It also enforces: **if `isActive` is `false`, return `404` regardless of caller role** — including for the owner. A second `DELETE` on an already-soft-deleted project will itself 404 via this same check. (Phase 2: reactivating a soft-deleted project needs a separate `include_inactive` code path.)

**Submission is intentionally outside the role hierarchy:** Owner > Editor > Viewer governs project management and data access (schema edits, viewing/exporting/deleting submissions, managing collaborators). Submitting a response requires *authentication* (or, via the public route, nothing at all) but not *project membership*. Keep these two concepts distinct in `require_role` vs. the submit routes' own auth checks.

## Standard Error Shape

```json
{"error": "human-readable message", "code": "short_machine_code", "fields": [{"field": "q1", "message": "Required"}]}
```
`fields` is either `null` (no field-level detail) or a list of `{"field": ..., "message": ...}` objects — never a bare list of field-name strings. `validate_schema`/`validate_submission` already return this exact shape; routes just pass it through.

**FastAPI's default validation errors must not leak through.** A Pydantic/FastAPI request-shape failure (wrong types, missing required body keys, `extra="forbid"` violations) by default produces FastAPI's built-in `{"detail": [...]}` response, which doesn't match the shape above. Register a global exception handler:
```python
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    fields = [{"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()]
    return JSONResponse(status_code=400, content={"error": "Request validation failed", "code": "invalid_request", "fields": fields})
```
No route should ever return FastAPI's default `{"detail": [...]}` body.

**400 vs 422 — draw this line precisely:**
- **`400 invalid_request`** — the request body doesn't match the expected shape (wrong types, missing keys, `extra="forbid"` violations). Produced automatically by the handler above.
- **`422 invalid_submission` / `422 invalid_schema`** — the body has the right shape, but its *content* fails the dynamic, schema-driven checks in `validate_submission`/`validate_schema`. Raised explicitly by the route after calling the validation function.

**Timestamps:** all API responses serialize Firestore timestamps as ISO-8601 UTC strings (e.g. `"2026-08-14T10:30:00Z"`) — never raw Firestore `Timestamp` objects or epoch numbers. Applies to `createdAt` and `submittedAt`.

## Standard Error Codes

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `invalid_request` | Generic malformed request |
| 400 | `invalid_cursor` | Pagination cursor doesn't exist, is deleted, or belongs to another project |
| 401 | `unauthenticated` | Missing/invalid Firebase token |
| 403 | `forbidden` | Valid user, insufficient role |
| 403 | `not_project_owner` | User search called by someone who isn't an owner of any project |
| 404 | `not_found` | Project/submission/user doesn't exist, or project is inactive |
| 409 | `collaborator_exists` | Adding a UID that's already a collaborator |
| 409 | `collaborator_limit` | Adding a collaborator would exceed `MAX_COLLABORATORS` |
| 409 | `last_owner` | Attempting to remove/demote the last owner |
| 413 | `payload_too_large` | Submission body or export exceeds size/row limits |
| 422 | `invalid_submission` | `validate_submission` failed |
| 422 | `invalid_schema` | `validate_schema` failed |
| 429 | `rate_limited` | Public submit route throttled |
| 500 | `internal_error` | Unexpected failure |

## Success Status Codes

| Operation | Status |
|---|---|
| Create project / collaborator | `201` |
| Submit (authenticated or public) | `201` |
| Update project / schema / collaborator role | `200` |
| Delete project (soft) / collaborator | `200` (returns updated state) |
| Delete submission (hard) | `204` |
| All `GET` routes | `200` |

## Route Reference (for the frontend's `apiClient` — keep in sync)

| Method & Path | Auth | Role | Notes |
|---|---|---|---|
| `GET /v1/projects` | required | — | scoped to caller via `collaboratorUids` |
| `POST /v1/projects` | required | — | caller becomes owner |
| `GET /v1/projects/{id}` | required | viewer | |
| `PUT /v1/projects/{id}` | required | owner | title/description/isPublic |
| `PUT /v1/projects/{id}/schema` | required | editor | |
| `DELETE /v1/projects/{id}` | required | owner | soft delete |
| `GET /v1/projects/{id}/collaborators` | required | viewer | |
| `GET /v1/users/search?email=` | required | owner (any project) | |
| `POST /v1/projects/{id}/collaborators` | required | owner | |
| `PUT /v1/projects/{id}/collaborators/{uid}` | required | owner | |
| `DELETE /v1/projects/{id}/collaborators/{uid}` | required | owner | |
| `POST /v1/projects/{id}/submit` | **required** | — (no membership needed) | authenticated, non-anonymous |
| `GET /v1/projects/{id}/submissions` | required | viewer | cursor-paginated |
| `GET /v1/projects/{id}/submissions/{sub_id}` | required | viewer | |
| `DELETE /v1/projects/{id}/submissions/{sub_id}` | required | editor | hard delete |
| `GET /v1/projects/{id}/export?format=` | required | viewer | |
| `GET /v1/public/projects/{id}` | **none** (ignores auth header) | — | requires `isActive && isPublic` |
| `POST /v1/public/projects/{id}/submit` | **none** (ignores auth header) | — | `respondentId` always `null` |
| `GET /health` | none | — | for Render health check |

---

# Backend Implementation

**Setup**
- FastAPI with CORS enabled, origins read from a `CORS_ORIGINS` env var containing a **comma-separated list** (both `http://localhost:5173` for local dev and the production Vercel URL — never `*` in production).
- Firebase Admin SDK initialized from `FIREBASE_CREDENTIALS` (JSON string, secret) and `FIREBASE_PROJECT_ID`.
- `GET /health` — unauthenticated, returns `{"status": "ok"}` with `200`. Only confirms the process is up, not that Firebase is reachable — bad credentials should fail startup entirely rather than boot half-working.
- `get_current_user` dependency: verifies the `Authorization: Bearer <token>` Firebase ID token, returns the decoded UID, upserts `users/{uid}` (create-or-update). Raise `401` (`unauthenticated`) on missing/invalid token.
- `require_role(project_id, min_role)` dependency as defined above.

**Pagination:**
```
GET /v1/projects/{id}/submissions?limit=20&cursor=<last_submission_id>
```
- `limit` defaults to `DEFAULT_PAGE_SIZE`; outside `[MIN_PAGE_SIZE, MAX_PAGE_SIZE]` → `400` (`invalid_request`), never silently clamped.
- `cursor`, if provided, must be a non-empty string within a sane length (reject anything >200 chars as `400 invalid_cursor` without querying Firestore).
- Query: `.order_by("submittedAt", direction="DESCENDING").order_by("__name__").start_after(cursor_doc).limit(limit)`.
- **Cursor resolution:** resolve server-side: `cursor_doc = db.collection("submissions").document(cursor).get()`. If `cursor_doc.exists` is `False` (never existed, or was deleted since the cursor was issued — same check, known Phase 1 UX limitation, document it) or `cursor_doc.get("projectId") != project_id`, return `400` (`invalid_cursor`).
- **End of results:** if fewer documents than `limit` are returned, set `next_cursor: null`.
- No `sort`/`order` query param in Phase 1 — always newest-first.

**Routes**

Projects:
- `GET /v1/projects` — query `collaboratorUids array-contains <uid> AND isActive == true`. Needs a Firestore composite index — generate and test it against the Firebase emulator (or a dev Firestore project) during development, and commit the resulting `firestore.indexes.json` before deploying. Don't leave index discovery to a live first-run failure in production.
- `POST /v1/projects` — create project; caller becomes `owner`. Body: `{title, description}`, validated against `MAX_TITLE_LENGTH`/`MAX_DESCRIPTION_LENGTH` (`422` if exceeded). Defaults: `isActive: true`, `isPublic: false`, `schemaVersion: 1`, empty `schema.fields`.
- `GET /v1/projects/{id}` — requires `viewer`.
- `PUT /v1/projects/{id}` — requires `owner`. Body: `{title?, description?, isPublic?}`, same length validation. Last-write-wins.
- `PUT /v1/projects/{id}/schema` — requires `editor`. Body: full schema JSON. Run `validate_schema(new_schema)`; on failure `422` (`invalid_schema`) with specifics in `fields`. On success, write the schema and atomically increment `schemaVersion` **in the same transaction**.
- `DELETE /v1/projects/{id}` — requires `owner`. **Soft delete**: `isActive: false`.

**Schema validation function:**
```python
def validate_schema(schema: dict) -> list[dict]:
    """
    Returns [{"field": <field_id_or_'schema'>, "message": "..."}] (empty = valid). Checks:
      - schema["fields"] is a list (MAY be empty — a newly created project has
        no fields yet and must still be a valid, saveable schema; empty is not
        an error), length <= MAX_SCHEMA_FIELDS
      - every field's "id", "type", "label" are non-empty strings
      - field "id" matches FIELD_ID_PATTERN and is unique within the schema
      - "type" is one of: "text", "multiple_choice", "rating"
      - "required" is a boolean if present; defaults to False if omitted
      - "label" length <= MAX_LABEL_LENGTH
      - multiple_choice: "options" is a non-empty list of unique, non-empty
        strings (<= MAX_OPTIONS_PER_FIELD, each <= MAX_OPTION_LENGTH)
      - rating: "min"/"max" are integers with
        MIN_RATING_BOUND <= min <= max <= MAX_RATING_BOUND

    Note: an empty schema is valid to *save*, but the frontend Form Viewer/
    public form should show a "this form has no fields yet" state rather
    than an empty submit button when schema.fields is [].
    """
```

Collaborators (all writes below happen inside a single Firestore transaction that also re-checks `MAX_COLLABORATORS` against the freshly-read list, to close the race where two concurrent adds could each pass a pre-transaction check):
- `GET /v1/projects/{id}/collaborators` — requires `viewer`.
- `GET /v1/users/search?email=<exact_email>` — requires the caller to be an `owner` on at least one project, else `403` (`not_project_owner`). Check: query `projects` where `collaboratorUids array-contains <caller_uid>`, filter in application code for `role == "owner"` (Firestore can't match a partial object inside an array field directly). Returns `{uid, email, displayName}` on an exact `emailNormalized` match, or `404`. Document as a known limitation: this lets any project owner confirm whether a given email has an account.
- `POST /v1/projects/{id}/collaborators` — requires `owner`. Body: `{uid, role}`, `role` in `["owner","editor","viewer"]`. `409` (`collaborator_exists`) if `uid` already present. `409` (`collaborator_limit`) if this would exceed `MAX_COLLABORATORS`.
- `PUT /v1/projects/{id}/collaborators/{uid}` — requires `owner`. Body: `{role}`. `409` (`last_owner`) if this would demote the last remaining owner.
- `DELETE /v1/projects/{id}/collaborators/{uid}` — requires `owner`. `409` (`last_owner`) if it would remove the last remaining owner.

> **`users` collection population:** only `get_current_user`'s upsert populates this — a user must have logged in at least once before they're searchable. No invitation system in Phase 1.

Submissions — **two distinct routes with different auth requirements; do not blur them:**
- `POST /v1/projects/{id}/submit` — **requires a valid Firebase token** (`401` if missing/invalid). No project role required beyond being authenticated at all — any logged-in user may submit, not just collaborators; intentional. Project must be active (`404` if not). `respondentId` set from the verified token's UID. Body: `{responses: {...}}`, ≤ `MAX_SUBMISSION_BYTES` (else `413`). Run `validate_submission`; `422` on failure.
- `GET /v1/projects/{id}/submissions` — requires `viewer`. Cursor-paginated.
- `GET /v1/projects/{id}/submissions/{sub_id}` — requires `viewer`. Fetch and verify `submission["projectId"] == project_id`; `404` if not (or if it doesn't exist).
- `DELETE /v1/projects/{id}/submissions/{sub_id}` — requires `editor`. Same `projectId` check. **Hard delete** (intentionally asymmetric with the project's soft delete — document as deliberate).
- `GET /v1/projects/{id}/export?format=csv|xlsx` — requires `viewer`. Query with `.limit(MAX_EXPORT_ROWS + 1)` — never unbounded. If more than `MAX_EXPORT_ROWS` documents, `413` without processing further. Otherwise flatten into columns in this exact order: `submissionId`, `respondentId`, `schemaVersion`, `submittedAt` (ISO-8601 UTC), then one column per schema field ID (`q1`, `q2`, ...) in schema order — field IDs as headers, not labels. **Value serialization:** `rating` → numeric as-is; `multiple_choice` → selected string as-is; `text` → string as-is; blank optional field → empty cell, not `"None"`/`"null"`/`"NaN"`. **Zero submissions → still return a valid file with header row only**, not `404`/empty body. Avoid holding more than one full in-memory copy of the flattened dataset. Stream from `io.BytesIO`, never write to disk. Filename: `{project_title_slugified}_{YYYY-MM-DD}.csv`/`.xlsx`. MIME: `text/csv` / `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.

**Submission validation function:**
```python
def validate_submission(schema: dict, responses: dict) -> list[dict]:
    """
    Returns [{"field": "q1", "message": "..."}] (empty = valid). Per schema field:
      - required: present and non-empty. Non-empty is type-specific:
          text:            missing, null, or whitespace-only -> invalid
          rating:          missing or null -> invalid
          multiple_choice: missing, null, or "" -> invalid
      - text: value must be a str; length <= MAX_TEXT_RESPONSE_LENGTH
      - rating: value must be an int (reject "4", True/False, floats);
        min <= value <= max for that field
      - multiple_choice: value must be a str exactly matching one of "options"
    Additionally, reject any key in `responses` not present in the schema's
    field IDs — report each as {"field": <key>, "message": "Unknown field"}.
    """
```

There is no separate `GET /v1/user/projects` — `GET /v1/projects` is already scoped to the caller; don't build a redundant alias.

Public (anonymous — **these routes must ignore any `Authorization` header present; they never attempt to authenticate the caller**, so an accidentally-attached token from a logged-in user's session doesn't change behavior):
- `GET /v1/public/projects/{id}` — requires `isActive == true` AND `isPublic == true`, else `404`. Returns only `{title, description, schema}` via a dedicated `PublicProjectResponse` Pydantic model — never serialize the full Firestore project document.
- `POST /v1/public/projects/{id}/submit` — same `isActive`/`isPublic` check, else `404`. `respondentId` always `null`, unconditionally. Same validation/size limits as the authenticated route. Rate-limited.

**Security notes**
- Rate-limit `POST /v1/public/projects/{id}/submit` to **5 requests/minute/IP** (`slowapi` or equivalent). Document in the README's Known Limitations: (a) in-memory limiter only works on a single instance; (b) IP-based limiting affects everyone behind a shared IP as one pool; (c) 5/min is a conservative starting point, not validated production number.
- Never trust a `role` or `uid` from the request body for authorization — always re-derive identity from the verified token and re-fetch `collaborators` from Firestore on every check.

---

# File Structure

```
project-root/
├── firebase.json
├── firestore.indexes.json
├── .firebaserc
├── backend/
│   ├── main.py
│   ├── firebase_init.py
│   ├── dependencies.py
│   ├── crud.py                # all Firestore reads/writes, incl. transactions
│   ├── models.py               # Pydantic models for API request/response bodies
│   ├── limits.py                # MAX_* constants
│   ├── routes/
│   │   ├── projects.py
│   │   ├── submissions.py
│   │   └── public.py
│   ├── tests/
│   │   └── test_core.py
│   └── requirements.txt
├── frontend/                   # built from the paired frontend prompt — not part of this task
└── README.md                   # shared doc; this prompt owns the backend sections
```

`firebase.json` and `firestore.indexes.json` live at the project root, not inside `backend/`. Minimum `firebase.json`:
```json
{ "firestore": { "indexes": "firestore.indexes.json" } }
```
Before running `firebase deploy --only firestore:indexes`, run `firebase use <project-id>` once (persists in `.firebaserc`, which should be committed) or pass `--project <project-id>` on every deploy. Document `firebase login` as a one-time local setup step in the README.

`validate_schema` and `validate_submission` operate on plain dicts, not Pydantic models — internal validation helpers, not API boundaries. Pydantic models are required specifically for FastAPI route request/response bodies.

**Render deployment setting:** since `main.py` lives in `backend/`, Render's **Root Directory** must be set to `backend`.

---

# Required Tests (`pytest`)

1. A `viewer` gets `403` calling `PUT .../schema`; an `editor` and a `viewer` both get `403` calling `PUT /v1/projects/{id}`.
2. An inactive project returns `404` from `GET /v1/projects/{id}`, even for its owner.
3. `validate_submission` rejects: a missing required field, an out-of-range rating, a wrong-typed rating (`"4"`), an invalid multiple-choice value, and an unknown response key. Verify a `required: false` field simply omitted from `responses` passes.
4. `validate_schema` rejects: duplicate field IDs, a field ID with a space, a `multiple_choice` field with no options, a `rating` field where `min > max`, a rating `min` below `MIN_RATING_BOUND`, a rating `max` above `MAX_RATING_BOUND`. Verify an **empty** `fields: []` schema is accepted.
5. Adding a duplicate collaborator UID returns `409`. After add/remove/role-change, verify `collaborators` and `collaboratorUids` stay consistent.
6. Removing (or demoting) the last owner returns `409`.
7. A pagination `cursor` belonging to a different project's submission returns `400`.
8. Public endpoint access matrix — all four combinations of `isActive`/`isPublic` against both `GET /v1/public/projects/{id}` and `POST /v1/public/projects/{id}/submit`: only `isActive=true, isPublic=true` succeeds; the other three all `404`.
9. `POST /v1/projects/{id}/submit` returns `401` with no auth token; with a valid token from a non-collaborator, it succeeds.
10. `POST /v1/public/projects/{id}/submit` with a valid `Authorization` token attached still sets `respondentId: null`.
11. A submission body with extra fields like `respondentId` is rejected with `400 invalid_request` via the global handler.
12. `POST /v1/projects` with `title`/`description` over their max lengths returns `422`.
13. After `PUT .../schema` increments `schemaVersion` 1→2, a subsequent submission is stamped `schemaVersion: 2`.
14. A 6th public-submit request from the same IP within a minute returns `429`. **Rate-limiter state must be reset between test cases.**

---

# Coding Standards

- Type hints on every function.
- No data ever written to local disk — exports use `io.BytesIO` only.
- Secrets only via environment variables — never hardcoded.
- Every route must handle its documented error cases explicitly with the standard shape/code, not a bare 500.

---

# Deployment

**Backend (Render):**
- Root Directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- Health check path: `/health`
- Env vars: `FIREBASE_CREDENTIALS`, `FIREBASE_PROJECT_ID`, `CORS_ORIGINS`

**Firestore indexes:** run `firebase deploy --only firestore:indexes` from the project root after the composite index (`collaboratorUids array-contains` + `isActive ==`, and `submittedAt`+`__name__` for submissions ordering) has been generated and tested via the emulator.

**README must include** (this backend prompt owns these sections; the frontend prompt adds its own): architecture overview, local backend setup, Firebase project/Auth/Firestore setup, backend environment variables (all secret, clearly labeled), local run instructions, Render deployment, Firestore index generation, security model summary (roles, `isPublic`, soft vs. hard delete), full API endpoint list, and a **Known Phase 1 Limitations** section covering: single-instance rate limiting, IP-based limiting affecting shared connections, no collaborator invitations by email, no duplicate-submission prevention, no schema migration, last-write-wins on concurrent edits, `MAX_EXPORT_ROWS` hard cap, owner-gated email search revealing account existence.

---

# Definition of Done (Backend)

- [ ] A user can register (Firebase Auth — see frontend prompt), and once logged in, create a project, add fields to its schema, and save it.
- [ ] An owner can add a collaborator by email search with a role, change an existing collaborator's role, and remove one; role enforced on every route.
- [ ] Adding a duplicate collaborator returns `409 collaborator_exists`; exceeding `MAX_COLLABORATORS` returns `409 collaborator_limit`; removing/demoting the last owner returns `409 last_owner`.
- [ ] `POST /v1/projects/{id}/submit` requires a valid auth token and sets `respondentId` from the token.
- [ ] `POST /v1/public/projects/{id}/submit` ignores any `Authorization` header, always sets `respondentId: null`, 404s when `isPublic` is `false`.
- [ ] Export is bounded by a `limit(MAX_EXPORT_ROWS + 1)` query, never an unbounded read.
- [ ] Pagination cursors are resolved server-side, validated against the project, treat a deleted/missing cursor doc as `400 invalid_cursor`, return `next_cursor: null` at the end.
- [ ] Public submit route is rate-limited to 5/minute/IP, and this is tested.
- [ ] Project deletion is soft; submission deletion is hard — both intentional and documented.
- [ ] `validate_submission`/`validate_schema` enforce everything specified above.
- [ ] Schema updates increment `schemaVersion` atomically inside the schema-write transaction; new submissions stamped with current `schemaVersion`.
- [ ] `collaborators`/`collaboratorUids` writes and the `MAX_COLLABORATORS` check happen inside the same transaction.
- [ ] `GET/DELETE .../submissions/{sub_id}` verify `projectId` matches the URL.
- [ ] Render's Root Directory is set to `backend`.
- [ ] The required pytest suite passes.
- [ ] An empty schema (`fields: []`) can be saved without a `422`.
- [ ] All externally-facing Pydantic request models use `extra="forbid"`.
- [ ] `?limit=` outside bounds returns `400`, not silently clamped.
- [ ] Export of a project with zero submissions returns a valid file with header row only.
- [ ] No route ever returns FastAPI's default `{"detail": [...]}` error body.
- [ ] `400` vs `422` used precisely per the rule above, not interchangeably.
- [ ] All API-serialized timestamps are ISO-8601 UTC strings.
- [ ] **The API Contract Reference section above matches the same section in the frontend prompt exactly** — routes, error codes, success codes, and data shapes are the single source of truth both AI sessions were built against.

---

# Phase 2 Backlog — Explicitly NOT Part of This Build

- Skip/conditional logic in the form schema
- File/media upload attachments (Firebase Storage)
- Per-user API keys for programmatic access
- Webhooks on new submission
- Email-based collaborator invitations for unregistered users
- Export/access audit logging
- Project reactivation after soft delete
- Additional form field types (number, date, yes/no, GPS, file, long text)
- Optimistic concurrency (`expectedSchemaVersion`) for schema/metadata edits
- Denormalized `ownedProjects` array on `users` docs
- Chunked/streaming exports beyond `MAX_EXPORT_ROWS`
