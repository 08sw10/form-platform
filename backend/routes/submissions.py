"""
Submission management, cursor pagination, hard delete, and CSV/Excel export.
"""

import io
import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from google.cloud import firestore
from firebase_init import db
from dependencies import get_current_user, require_role
from models import SubmissionCreate, SubmissionResponse, SubmissionListResponse
from limits import (
    MAX_SUBMISSION_BYTES,
    MAX_EXPORT_ROWS,
    DEFAULT_PAGE_SIZE,
    MIN_PAGE_SIZE,
    MAX_PAGE_SIZE,
)
from crud import validate_submission, format_iso_timestamp

router = APIRouter(prefix="/v1", tags=["submissions"])


def _serialize_submission(doc_id: str, data: dict) -> dict:
    """Helper to convert Firestore submission doc to SubmissionResponse dict."""
    return {
        "submissionId": doc_id,
        "respondentId": data.get("respondentId"),
        "schemaVersion": data.get("schemaVersion", 1),
        "submittedAt": format_iso_timestamp(data.get("submittedAt")),
        "responses": data.get("responses", {}),
    }


def _slugify(text: str) -> str:
    """Convert text to a safe filename slug."""
    text = re.sub(r"[^\w\s-]", "", text).strip().lower()
    return re.sub(r"[-\s]+", "_", text) or "form_export"


@router.post("/projects/{id}/submit", response_model=SubmissionResponse, status_code=status.HTTP_201_CREATED)
async def submit_authenticated(
    id: str,
    body: SubmissionCreate,
    current_user: dict = Depends(get_current_user)
):
    """
    Submit a response to an active form as an authenticated user.
    Membership in project is NOT required. respondentId is stamped with caller's UID.
    """
    # Enforce payload byte limit
    raw_payload_size = len(json.dumps(body.model_dump()).encode("utf-8"))
    if raw_payload_size > MAX_SUBMISSION_BYTES:
        raise HTTPException(
            status_code=413,
            detail={
                "error": f"Submission body exceeds {MAX_SUBMISSION_BYTES} bytes limit",
                "code": "payload_too_large",
                "fields": None,
            }
        )

    project_ref = db.collection("projects").document(id)
    project_doc = project_ref.get()
    if not project_doc.exists:
        raise HTTPException(
            status_code=404,
            detail={"error": f"Project '{id}' not found", "code": "not_found", "fields": None}
        )

    project = project_doc.to_dict()
    if not project.get("isActive", True):
        raise HTTPException(
            status_code=404,
            detail={"error": f"Project '{id}' not found", "code": "not_found", "fields": None}
        )

    schema = project.get("schema", {"fields": []})
    errors = validate_submission(schema, body.responses)
    if errors:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "Submission validation failed",
                "code": "invalid_submission",
                "fields": errors,
            }
        )

    sub_data = {
        "projectId": id,
        "respondentId": current_user["uid"],
        "schemaVersion": project.get("schemaVersion", 1),
        "submittedAt": firestore.SERVER_TIMESTAMP,
        "responses": body.responses,
    }

    sub_ref = db.collection("submissions").document()
    sub_ref.set(sub_data)

    return _serialize_submission(sub_ref.id, {**sub_data, "submittedAt": format_iso_timestamp(None)})


@router.get("/projects/{id}/submissions", response_model=SubmissionListResponse)
async def list_submissions(
    id: str,
    limit: int = Query(DEFAULT_PAGE_SIZE),
    cursor: Optional[str] = Query(None),
    project: dict = Depends(require_role("viewer"))
):
    """List submissions for a project, cursor-paginated and newest first. Requires viewer role."""
    if limit < MIN_PAGE_SIZE or limit > MAX_PAGE_SIZE:
        raise HTTPException(
            status_code=400,
            detail={
                "error": f"Query parameter 'limit' must be between {MIN_PAGE_SIZE} and {MAX_PAGE_SIZE}",
                "code": "invalid_request",
                "fields": None,
            }
        )

    cursor_doc = None
    if cursor is not None:
        if not cursor.strip() or len(cursor) > 200:
            raise HTTPException(
                status_code=400,
                detail={"error": "Invalid pagination cursor", "code": "invalid_cursor", "fields": None}
            )
        cursor_snapshot = db.collection("submissions").document(cursor).get()
        if not cursor_snapshot.exists or cursor_snapshot.to_dict().get("projectId") != id:
            raise HTTPException(
                status_code=400,
                detail={
                    "error": "Cursor document does not exist, was deleted, or belongs to another project",
                    "code": "invalid_cursor",
                    "fields": None,
                }
            )
        cursor_doc = cursor_snapshot

    subs_ref = db.collection("submissions")
    query = (
        subs_ref.where("projectId", "==", id)
        .order_by("submittedAt", direction=firestore.Query.DESCENDING)
        .order_by("__name__", direction=firestore.Query.DESCENDING)
    )

    if cursor_doc:
        query = query.start_after(cursor_doc)

    query = query.limit(limit)
    docs = list(query.stream())

    items = [_serialize_submission(d.id, d.to_dict()) for d in docs]
    next_cursor = docs[-1].id if len(docs) == limit else None

    return {"items": items, "next_cursor": next_cursor}


@router.get("/projects/{id}/submissions/{sub_id}", response_model=SubmissionResponse)
async def get_submission(
    id: str,
    sub_id: str,
    project: dict = Depends(require_role("viewer"))
):
    """Get a single submission. Requires viewer role."""
    sub_doc = db.collection("submissions").document(sub_id).get()
    if not sub_doc.exists or sub_doc.to_dict().get("projectId") != id:
        raise HTTPException(
            status_code=404,
            detail={"error": f"Submission '{sub_id}' not found for this project", "code": "not_found", "fields": None}
        )

    return _serialize_submission(sub_doc.id, sub_doc.to_dict())


@router.delete("/projects/{id}/submissions/{sub_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_submission(
    id: str,
    sub_id: str,
    project: dict = Depends(require_role("editor"))
):
    """Hard delete a submission. Requires editor role."""
    sub_doc = db.collection("submissions").document(sub_id).get()
    if not sub_doc.exists or sub_doc.to_dict().get("projectId") != id:
        raise HTTPException(
            status_code=404,
            detail={"error": f"Submission '{sub_id}' not found for this project", "code": "not_found", "fields": None}
        )

    db.collection("submissions").document(sub_id).delete()
    return None


@router.get("/projects/{id}/export")
async def export_submissions(
    id: str,
    format: str = Query("csv"),
    project: dict = Depends(require_role("viewer"))
):
    """
    Export project submissions to CSV or XLSX. Requires viewer role.
    Streams directly from memory via BytesIO.
    """
    fmt = format.lower()
    if fmt not in ["csv", "xlsx"]:
        raise HTTPException(
            status_code=400,
            detail={"error": "Export format must be either 'csv' or 'xlsx'", "code": "invalid_request", "fields": None}
        )

    # Query with MAX_EXPORT_ROWS + 1
    subs_query = (
        db.collection("submissions")
        .where("projectId", "==", id)
        .order_by("submittedAt", direction=firestore.Query.DESCENDING)
        .order_by("__name__", direction=firestore.Query.DESCENDING)
        .limit(MAX_EXPORT_ROWS + 1)
    )
    docs = list(subs_query.stream())

    if len(docs) > MAX_EXPORT_ROWS:
        raise HTTPException(
            status_code=413,
            detail={
                "error": f"Project submissions exceed the maximum export limit of {MAX_EXPORT_ROWS} rows.",
                "code": "payload_too_large",
                "fields": None,
            }
        )

    field_ids = [
        f["id"]
        for f in project.get("schema", {}).get("fields", [])
        if isinstance(f, dict) and "id" in f
    ]
    columns = ["submissionId", "respondentId", "schemaVersion", "submittedAt"] + field_ids

    rows = []
    for d in docs:
        data = d.to_dict()
        row = {
            "submissionId": d.id,
            "respondentId": data.get("respondentId") or "",
            "schemaVersion": data.get("schemaVersion", 1),
            "submittedAt": format_iso_timestamp(data.get("submittedAt")),
        }
        resps = data.get("responses", {})
        for fid in field_ids:
            val = resps.get(fid)
            # Blank optional field -> empty cell
            row[fid] = "" if val is None else val
        rows.append(row)

    df = pd.DataFrame(rows, columns=columns) if rows else pd.DataFrame(columns=columns)
    
    slug_title = _slugify(project.get("title", "form"))
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    output_stream = io.BytesIO()

    if fmt == "csv":
        csv_bytes = df.to_csv(index=False).encode("utf-8")
        output_stream.write(csv_bytes)
        output_stream.seek(0)
        filename = f"{slug_title}_{today_str}.csv"
        media_type = "text/csv"
    else:
        with pd.ExcelWriter(output_stream, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="Submissions")
        output_stream.seek(0)
        filename = f"{slug_title}_{today_str}.xlsx"
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    return StreamingResponse(
        output_stream,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )
