"""
Public (anonymous) endpoints for viewing and submitting public forms.
Rate limited to 5 requests / minute / IP.
"""

import json
from typing import Any, Dict
from fastapi import APIRouter, HTTPException, Request, status
from google.cloud import firestore
from slowapi import Limiter
from slowapi.util import get_remote_address
from firebase_init import db
from models import SubmissionCreate, PublicProjectResponse, SubmissionResponse
from limits import MAX_SUBMISSION_BYTES
from crud import validate_submission, format_iso_timestamp

limiter = Limiter(key_func=get_remote_address)
router = APIRouter(prefix="/v1/public", tags=["public"])


def _serialize_submission(doc_id: str, data: dict) -> dict:
    """Helper to convert Firestore submission doc to SubmissionResponse dict."""
    return {
        "submissionId": doc_id,
        "respondentId": None,
        "schemaVersion": data.get("schemaVersion", 1),
        "submittedAt": format_iso_timestamp(data.get("submittedAt")),
        "responses": data.get("responses", {}),
    }


@router.get("/projects/{id}", response_model=PublicProjectResponse)
async def get_public_project(id: str):
    """
    Get public form definition.
    Requires isActive == True AND isPublic == True, else 404.
    Ignores any Authorization header.
    """
    doc = db.collection("projects").document(id).get()
    if not doc.exists:
        raise HTTPException(
            status_code=404,
            detail={"error": f"Public form '{id}' not found", "code": "not_found", "fields": None}
        )

    project = doc.to_dict()
    if not project.get("isActive", True) or not project.get("isPublic", False):
        raise HTTPException(
            status_code=404,
            detail={"error": f"Public form '{id}' not found", "code": "not_found", "fields": None}
        )

    return {
        "title": project.get("title", ""),
        "description": project.get("description", ""),
        "schema": project.get("schema", {"fields": []}),
    }


@router.post("/projects/{id}/submit", response_model=SubmissionResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
async def submit_public(request: Request, id: str, body: SubmissionCreate):
    """
    Submit anonymously to a public form.
    Rate limited to 5/minute/IP.
    respondentId is ALWAYS null, even if an Authorization header was attached.
    """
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

    doc = db.collection("projects").document(id).get()
    if not doc.exists:
        raise HTTPException(
            status_code=404,
            detail={"error": f"Public form '{id}' not found", "code": "not_found", "fields": None}
        )

    project = doc.to_dict()
    if not project.get("isActive", True) or not project.get("isPublic", False):
        raise HTTPException(
            status_code=404,
            detail={"error": f"Public form '{id}' not found", "code": "not_found", "fields": None}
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
        "respondentId": None,
        "schemaVersion": project.get("schemaVersion", 1),
        "submittedAt": firestore.SERVER_TIMESTAMP,
        "responses": body.responses,
    }

    sub_ref = db.collection("submissions").document()
    sub_ref.set(sub_data)

    return _serialize_submission(sub_ref.id, {**sub_data, "submittedAt": format_iso_timestamp(None)})
