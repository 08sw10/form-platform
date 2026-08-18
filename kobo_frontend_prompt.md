# Vibe Coding Prompt: Dynamic Form Collection Platform — FRONTEND (Phase 1)

Copy and paste everything below into your AI code editor (Cursor, Windsurf, Antigravity, Copilot, etc.) as a dedicated frontend build task.

> **This is one of two paired prompts.** A separate `kobo_backend_prompt.md` covers the FastAPI backend and should be built (and ideally deployed) first, so this frontend has a real API to call against. Both prompts share the exact same **API Contract Reference** section below — if the backend prompt is ever edited, mirror the edit here too.

---

# Scope Discipline (read first)

This prompt defines **Phase 1 frontend only** — a working, secure SPA that talks to an already-built backend. A "Phase 2 backlog" is listed at the bottom for features explicitly **out of scope**. Do not implement anything from it.

**On the "KoboToolbox-style" framing:** conceptual reference only — three field types, no offline mode, GPS, media, skip logic, or XLSForm support. If you find yourself about to add a feature not explicitly listed in this document, stop and don't.

Building a smaller, fully-correct system is the goal — not a large, half-working one.

---

# Role & Objective

You are an expert React engineer. Build the React SPA for a form-creation and data-collection platform: users create projects (forms), collaborate with role-based permissions, collect submissions, and export data.

- **Stack:** React SPA, deployed on **Vercel** (single deployment target). Do **not** build a Streamlit alternative — this is the one and only frontend.
- **Auth:** Firebase Authentication (client SDK) — the frontend talks to Firebase Auth directly for login/register/token issuance, since that's what Firebase Auth is for.
- **Critical rule:** This frontend must **never** talk to Cloud Firestore directly, and must never import the Firestore SDK. All project/submission/collaborator data reads and writes go through the FastAPI backend (built from the paired backend prompt) via HTTPS calls with a Firebase ID token attached. The backend holds the only Firestore credentials and enforces all permissions — this frontend enforces nothing on its own beyond basic UX guardrails (e.g. hiding a button a viewer shouldn't see), since the backend re-checks everything regardless.

---

# API Contract Reference

**⚠️ This entire section must be identical to the same section in `kobo_backend_prompt.md`. Do not invent alternate error codes, status codes, or route shapes not listed here — this is exactly what the backend actually returns.**

## Role Model (for UI purposes)

Roles form a strict hierarchy: **Owner > Editor > Viewer**. There is no separate "Respondent" role — anyone (even a non-collaborator) can submit to a project via the authenticated route, and anyone at all can submit via the public route if `isPublic` is true. The frontend should use the caller's role (returned as part of project data — see Data Shapes below) purely for UI purposes (showing/hiding buttons like "Delete project" for non-owners), never as the actual security boundary — the backend enforces the real boundary and will `403`/`404` regardless of what the UI shows.

## Standard Error Shape

Every backend error response has this shape:
```json
{"error": "human-readable message", "code": "short_machine_code", "fields": [{"field": "q1", "message": "Required"}]}
```
`fields` is either `null` or a list of `{"field": ..., "message": ...}` objects. Use `fields` directly to render field-specific form errors (e.g. under the "Title" input) — don't parse `error` as a string to extract field names.

**Timestamps:** all timestamps from the API (`createdAt`, `submittedAt`) arrive as ISO-8601 UTC strings (e.g. `"2026-08-14T10:30:00Z"`) — parse with `new Date(...)`, don't expect a Firestore Timestamp object or epoch number.

## Standard Error Codes

| HTTP | `code` | Meaning | Suggested UI |
|---|---|---|---|
| 400 | `invalid_request` | Malformed request | Generic "something went wrong" — this shouldn't normally happen from a correctly-built form |
| 400 | `invalid_cursor` | Pagination cursor invalid/deleted/cross-project | Reset pagination to the first page |
| 401 | `unauthenticated` | Missing/invalid Firebase token | Clear auth state, redirect to `/login` |
| 403 | `forbidden` | Valid user, insufficient role | Show the backend's `error` message as a permission notice |
| 403 | `not_project_owner` | Non-owner tried collaborator search | Show a message explaining owner-only access |
| 404 | `not_found` | Project/submission/user doesn't exist or is inactive | "Not found" state |
| 409 | `collaborator_exists` | Duplicate collaborator add | Show as a conflict notice |
| 409 | `collaborator_limit` | Over `MAX_COLLABORATORS` | Show as a conflict notice |
| 409 | `last_owner` | Can't remove/demote last owner | Show as a conflict notice |
| 413 | `payload_too_large` | Submission/export too large | Show as a size/limit notice |
| 422 | `invalid_submission` | Submission failed validation | Render `fields` inline on the form |
| 422 | `invalid_schema` | Schema failed validation | Render `fields` inline in the builder |
| 429 | `rate_limited` | Public submit throttled | "Too many submissions, please wait and try again" |
| 500 | `internal_error` | Unexpected failure | Generic error message |

## Success Status Codes

| Operation | Status |
|---|---|
| Create project / collaborator | `201` |
| Submit (authenticated or public) | `201` |
| Update project / schema / collaborator role | `200` |
| Delete project (soft) / collaborator | `200` |
| Delete submission (hard) | `204` |
| All `GET` routes | `200` |

## Route Reference

| Method & Path | Auth | Notes for the frontend |
|---|---|---|
| `GET /v1/projects` | attach token | Dashboard list |
| `POST /v1/projects` | attach token | Body: `{title, description}` |
| `GET /v1/projects/{id}` | attach token | |
| `PUT /v1/projects/{id}` | attach token | Body: `{title?, description?, isPublic?}` |
| `PUT /v1/projects/{id}/schema` | attach token | Body: full schema JSON |
| `DELETE /v1/projects/{id}` | attach token | Soft delete |
| `GET /v1/projects/{id}/collaborators` | attach token | |
| `GET /v1/users/search?email=` | attach token | Collaborator-add search |
| `POST /v1/projects/{id}/collaborators` | attach token | Body: `{uid, role}` |
| `PUT /v1/projects/{id}/collaborators/{uid}` | attach token | Body: `{role}` |
| `DELETE /v1/projects/{id}/collaborators/{uid}` | attach token | |
| `POST /v1/projects/{id}/submit` | attach token | Body: `{responses: {...}}` — used by the authenticated Form Viewer |
| `GET /v1/projects/{id}/submissions?limit=&cursor=` | attach token | Data Table, cursor-paginated |
| `GET /v1/projects/{id}/submissions/{sub_id}` | attach token | |
| `DELETE /v1/projects/{id}/submissions/{sub_id}` | attach token | Hard delete |
| `GET /v1/projects/{id}/export?format=csv\|xlsx` | attach token | Triggers file download |
| `GET /v1/public/projects/{id}` | **no token** | Public Form Page |
| `POST /v1/public/projects/{id}/submit` | **no token** | Public Form Page submit |

## Data Shapes the Frontend Renders

```json
// Project (authenticated GET /v1/projects/{id} and list items)
{
  "projectId": "string",
  "title": "string",
  "description": "string",
  "createdAt": "2026-08-14T10:30:00Z",
  "isActive": true,
  "isPublic": false,
  "schemaVersion": 1,
  "schema": { "fields": [ {"id": "q1", "type": "text", "label": "...", "required": true} ] },
  "collaborators": [ {"uid": "...", "role": "owner"} ]
}

// PublicProjectResponse (GET /v1/public/projects/{id}) — deliberately minimal
{ "title": "string", "description": "string", "schema": { "fields": [ /* same field shape */ ] } }

// Submission (GET .../submissions and .../submissions/{sub_id})
{
  "submissionId": "string",
  "respondentId": "string | null",
  "schemaVersion": 1,
  "submittedAt": "2026-08-14T10:30:00Z",
  "responses": { "q1": "John", "q2": "Male", "q3": 4 }
}

// Field types in schema.fields[].type
"text" | "multiple_choice" | "rating"
// text: {id, type, label, required}
// multiple_choice: {id, type, label, required, options: ["A","B"]}
// rating: {id, type, label, required, min, max}
```

`isPublic` meaning, precisely (for the Collaborator/Settings UI copy): this flag gates only the two anonymous `/public/...` routes. It does **not** restrict which authenticated users can submit — any logged-in user can always use the authenticated submit route regardless of `isPublic`. Phrase the toggle in the UI as something like "Allow anonymous public submissions" rather than "Make project private," since it isn't a full privacy switch.

---

# Limits the Frontend Should Reflect in UX

These are enforced server-side regardless — the backend always re-validates — but mirroring them client-side avoids a round-trip just to discover a length limit:

```
MAX_TITLE_LENGTH = 150          // character counter on the title input
MAX_DESCRIPTION_LENGTH = 2000   // character counter on the description textarea
MAX_LABEL_LENGTH = 300          // field label input in the Form Builder
MAX_OPTION_LENGTH = 200         // multiple_choice option input
MAX_OPTIONS_PER_FIELD = 50      // cap "add option" button, or just let the backend 422 and show the error
MAX_TEXT_RESPONSE_LENGTH = 10000 // character counter on text-type form fields
MAX_EXPORT_ROWS = 100000        // shown as a warning before triggering export
```
If a limit constant changes in the backend prompt, update these to match.

---

# Frontend Implementation

Pages and routes (React Router):
1. **Register** (`/register`) — `createUserWithEmailAndPassword()`.
2. **Login** (`/login`) — `signInWithEmailAndPassword()`. `onAuthStateChanged` drives `AuthContext`; ID token stays in memory only, never `localStorage`.
3. **Dashboard** (`/dashboard`) — user's projects (`GET /v1/projects`) with role badge derived from `collaborators` for the current UID.
4. **Form Builder** (`/projects/:id/builder`) — add/remove/reorder fields (text, multiple_choice, rating), each with type-specific properties (text: label+required; multiple_choice: label+required+options; rating: label+required+min+max). Saves via `PUT .../schema`. No skip logic. An empty `fields: []` schema is valid and saveable — show a "no fields yet" empty state, not an error.
5. **Form Viewer** (`/projects/:id/submit`) — for any logged-in, authenticated user submitting via the authenticated route. **Project membership is not required** — this page is behind `PrivateRoute` (authentication only, not a role check); a logged-in non-collaborator can still reach and submit this form.
6. **Public Form Page** (`/public/:id`) — **not** behind `PrivateRoute`; the exact route public respondents use. Calls `GET /v1/public/projects/:id` to render and `POST /v1/public/projects/:id/submit` to submit — entirely separate code path from the authenticated Form Viewer, since it must work for a visitor with no account.
7. **Data Table** (`/projects/:id/submissions`) — cursor-paginated (`GET .../submissions?limit=&cursor=`), always newest-first, no client-side re-sort control (the API doesn't support it).
8. **Export button** — on the Data Table page; before calling the export endpoint, show a note like "Exports are limited to the first 100,000 submissions."
9. **Collaborator Management** (`/projects/:id/collaborators`) — email search (`GET /v1/users/search`) to add; role dropdown (`PUT .../collaborators/{uid}`) to change role; remove button (`DELETE`).

Every route except `/login`, `/register`, and `/public/:id` wrapped in `PrivateRoute`, redirecting to `/login` if unauthenticated.

- Tailwind for styling, no component library dependency.
- Single shared `apiClient` attaching `Authorization: Bearer <token>` via `getIdToken()` (transparently refreshes) to every request to the FastAPI backend — **never** to Firebase Auth calls themselves, which use the Firebase client SDK directly, not `apiClient`.
- **`apiClient` error handling** — dispatch on the backend's `code` field (see table above), not just the HTTP status, since some statuses map to multiple codes with different meanings (e.g. two different `409`s):
  - `unauthenticated` → clear local auth state, redirect to `/login` (never retry-loop)
  - `forbidden` / `not_project_owner` → show the backend's `error` message as a permission notice
  - `not_found` → "not found" state
  - `collaborator_exists` / `collaborator_limit` / `last_owner` → show `error` as a conflict notice
  - `payload_too_large` → show `error` as a size/limit notice
  - `invalid_submission` / `invalid_schema` → render field-specific errors from `fields`
  - `rate_limited` → "Too many submissions, please wait and try again"
  - **Network failure (no response at all — offline, DNS, CORS block)** → distinct generic message, e.g. "Can't reach the server, check your connection" — don't let this fall through to a blank crash or the generic handler
  - anything else / `internal_error` → generic error message
- Skip React Query — plain `useEffect` + `apiClient` is enough.

**Environment variables (Vite-style, all public/non-secret):**
```
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
VITE_API_BASE_URL   # the deployed backend's Render URL
```
These are Firebase's public web config (safe to expose in a bundle) — the backend's `FIREBASE_CREDENTIALS` service-account secret is a completely separate thing and must never appear here.

**Vercel SPA routing:** React Router routes like `/projects/abc/builder` don't exist as real server paths — without a rewrite rule, opening one directly (or refreshing) produces a server-side 404 on Vercel. Add a `vercel.json`:
```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```

---

# File Structure

```
project-root/
├── frontend/
│   ├── vercel.json
│   ├── src/
│   │   ├── App.jsx
│   │   ├── components/
│   │   ├── pages/
│   │   ├── contexts/AuthContext.jsx
│   │   └── api/client.js
│   ├── package.json
│   └── public/
├── backend/                   # built from the paired backend prompt — not part of this task
└── README.md                  # shared doc; this prompt contributes the frontend sections
```

---

# Coding Standards

- Functional components + hooks only.
- Never import the Firestore client SDK — Firebase Auth SDK only, everything else via `apiClient` to the backend.
- Secrets only via environment variables — never hardcoded (though note none of the `VITE_*` vars above are actually secret).
- Handle every documented error `code` from the API Contract Reference explicitly, not just a generic catch-all.

---

# Deployment

**Frontend (Vercel):**
- Root Directory: `frontend`
- Build command: `npm run build`
- Env vars: the `VITE_*` variables above, `VITE_API_BASE_URL` pointing at the deployed Render backend URL
- Ensure `vercel.json`'s rewrite rule is present so client-side routes don't 404 on direct load

**README contribution** (the backend prompt owns the base README structure; add these sections to it): local frontend setup, frontend environment variables (all public, clearly labeled as such vs. the backend's secret), how to run the frontend locally against a local or deployed backend, Vercel deployment steps, and a note that the frontend has no automated test suite in Phase 1 (see Testing note below).

---

# Testing Note

There is no required automated frontend test suite in Phase 1 — that would be scope creep for an MVP UI this size. Instead, manually verify the frontend against the **Definition of Done** checklist below and against the backend's own required pytest suite (which exercises the API this frontend depends on). If the backend's tests pass and this checklist is satisfied, that's sufficient confidence for Phase 1.

---

# Definition of Done (Frontend)

- [ ] A user can register, log in, create a project, add fields to its schema in the builder, and save — including saving an empty schema without error.
- [ ] Dashboard shows the user's projects with a role badge; role badges are derived from data, not hardcoded.
- [ ] Collaborator Management: add via email search, change role via dropdown, remove — all three wired to their respective endpoints with correct error handling on `409`s.
- [ ] The authenticated Form Viewer (`/projects/:id/submit`) is reachable and submittable by a logged-in user who is **not** a collaborator on that project (confirms the frontend doesn't accidentally add its own role gate the backend doesn't have).
- [ ] `/public/:id` is a real, working, unauthenticated page — not merely a backend route with no UI.
- [ ] Data Table paginates via cursor correctly and shows "no more results" at the end (`next_cursor: null`).
- [ ] Export button downloads a file and shows the row-cap warning beforehand.
- [ ] This frontend never imports the Firebase Firestore SDK — grep the codebase for `firestore` imports as a final check; there should be none.
- [ ] Auth token lives only in React state/context, refreshed via `getIdToken()` before each request; a `401`/`unauthenticated` response redirects to `/login` without looping.
- [ ] All routes except `/login`, `/register`, `/public/:id` are wrapped in `PrivateRoute`.
- [ ] `vercel.json` rewrite is present.
- [ ] Every error `code` in the API Contract Reference table has a corresponding handled case in `apiClient` — not just the HTTP status codes.
- [ ] **The API Contract Reference section above matches the same section in the backend prompt exactly.**

---

# Phase 2 Backlog — Explicitly NOT Part of This Build

- Skip/conditional logic in the form builder
- Media/file upload in the Form Builder or Viewer
- Auto-generated charts by field type
- Streamlit alternative dashboard
- Social login providers
- Real-time updates (Firestore listeners / websockets)
- Client-side sortable Data Table / `?sort=` query param
- Additional form field types (number, date, yes/no, GPS, file, long text) in the builder
