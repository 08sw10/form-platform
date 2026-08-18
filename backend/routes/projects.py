"""
Project management, schema builder, collaborator, and user search routes.
"""

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from google.cloud import firestore
from firebase_init import db
from dependencies import get_current_user, require_role
from models import (
    ProjectCreate,
    ProjectUpdate,
    SchemaUpdate,
    CollaboratorAdd,
    CollaboratorUpdate,
    ProjectResponse,
    CollaboratorItem,
    UserSearchResponse,
)
from limits import MAX_COLLABORATORS, MAX_TITLE_LENGTH, MAX_DESCRIPTION_LENGTH
from crud import validate_schema, format_iso_timestamp

router = APIRouter(prefix="/v1", tags=["projects"])


def _serialize_project(doc_id: str, data: dict) -> dict:
    """Helper to convert Firestore project document to ProjectResponse dict."""
    return {
        "projectId": doc_id,
        "title": data.get("title", ""),
        "description": data.get("description", ""),
        "createdAt": format_iso_timestamp(data.get("createdAt")),
        "isActive": data.get("isActive", True),
        "isPublic": data.get("isPublic", False),
        "schemaVersion": data.get("schemaVersion", 1),
        "schema": data.get("schema", {"fields": []}),
        "collaborators": [
            {"uid": c.get("uid"), "role": c.get("role")}
            for c in data.get("collaborators", [])
        ],
    }


@router.get("/projects", response_model=List[ProjectResponse])
async def list_projects(current_user: dict = Depends(get_current_user)):
    """List all active projects where the caller is a collaborator."""
    projects_ref = db.collection("projects")
    query = (
        projects_ref.where("collaboratorUids", "array_contains", current_user["uid"])
        .where("isActive", "==", True)
    )
    docs = query.stream()
    result = []
    for doc in docs:
        result.append(_serialize_project(doc.id, doc.to_dict()))
    return result


@router.post("/projects", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    body: ProjectCreate,
    current_user: dict = Depends(get_current_user)
):
    """Create a new project. Caller automatically becomes the owner."""
    if len(body.title) > MAX_TITLE_LENGTH or (body.description and len(body.description) > MAX_DESCRIPTION_LENGTH):
        raise HTTPException(
            status_code=422,
            detail={
                "error": "Title or description exceeds allowed length",
                "code": "invalid_request",
                "fields": None,
            }
        )

    project_data = {
        "title": body.title,
        "description": body.description or "",
        "createdBy": current_user["uid"],
        "createdAt": firestore.SERVER_TIMESTAMP,
        "isActive": True,
        "isPublic": False,
        "schemaVersion": 1,
        "schema": {"fields": []},
        "collaborators": [{"uid": current_user["uid"], "role": "owner"}],
        "collaboratorUids": [current_user["uid"]],
    }

    doc_ref = db.collection("projects").document()
    doc_ref.set(project_data)
    
    # Re-fetch or build response with current timestamp
    return _serialize_project(doc_ref.id, {**project_data, "createdAt": format_iso_timestamp(None)})


@router.get("/projects/{id}", response_model=ProjectResponse)
async def get_project(
    id: str,
    project: dict = Depends(require_role("viewer"))
):
    """Get project details. Requires viewer role."""
    return _serialize_project(project["projectId"], project)


@router.put("/projects/{id}", response_model=ProjectResponse)
async def update_project(
    id: str,
    body: ProjectUpdate,
    project: dict = Depends(require_role("owner"))
):
    """Update project metadata or isPublic flag. Requires owner role."""
    update_data = {}
    if body.title is not None:
        if len(body.title) > MAX_TITLE_LENGTH:
            raise HTTPException(
                status_code=422,
                detail={"error": f"Title exceeds {MAX_TITLE_LENGTH} characters", "code": "invalid_request", "fields": None}
            )
        update_data["title"] = body.title

    if body.description is not None:
        if len(body.description) > MAX_DESCRIPTION_LENGTH:
            raise HTTPException(
                status_code=422,
                detail={"error": f"Description exceeds {MAX_DESCRIPTION_LENGTH} characters", "code": "invalid_request", "fields": None}
            )
        update_data["description"] = body.description

    if body.isPublic is not None:
        update_data["isPublic"] = body.isPublic

    if update_data:
        db.collection("projects").document(id).update(update_data)
        project.update(update_data)

    return _serialize_project(id, project)


@router.put("/projects/{id}/schema", response_model=ProjectResponse)
async def update_schema(
    id: str,
    body: SchemaUpdate,
    project: dict = Depends(require_role("editor"))
):
    """Update form schema and atomically increment schemaVersion. Requires editor role."""
    schema_dict = body.model_dump()
    errors = validate_schema(schema_dict)
    if errors:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "Schema validation failed",
                "code": "invalid_schema",
                "fields": errors,
            }
        )

    project_ref = db.collection("projects").document(id)
    
    @firestore.transactional
    def _update_schema_tx(transaction):
        snapshot = project_ref.get(transaction=transaction)
        if not snapshot.exists:
            raise HTTPException(status_code=404, detail={"error": "Project not found", "code": "not_found", "fields": None})
        
        current_data = snapshot.to_dict()
        if not current_data.get("isActive", True):
            raise HTTPException(status_code=404, detail={"error": "Project not found", "code": "not_found", "fields": None})
        
        new_version = current_data.get("schemaVersion", 1) + 1
        transaction.update(project_ref, {
            "schema": schema_dict,
            "schemaVersion": firestore.Increment(1)
        })
        return {**current_data, "schema": schema_dict, "schemaVersion": new_version}

    transaction = db.transaction()
    updated_data = _update_schema_tx(transaction)
    return _serialize_project(id, updated_data)


@router.delete("/projects/{id}", response_model=ProjectResponse)
async def delete_project(
    id: str,
    project: dict = Depends(require_role("owner"))
):
    """Soft delete project (isActive: false). Requires owner role."""
    db.collection("projects").document(id).update({"isActive": False})
    project["isActive"] = False
    return _serialize_project(id, project)


# ---------------------------------------------------------
# Collaborator & User Search Routes
# ---------------------------------------------------------

@router.get("/projects/{id}/collaborators", response_model=List[CollaboratorItem])
async def list_collaborators(
    id: str,
    project: dict = Depends(require_role("viewer"))
):
    """List collaborators on a project. Requires viewer role."""
    return [
        {"uid": c.get("uid"), "role": c.get("role")}
        for c in project.get("collaborators", [])
    ]


@router.get("/users/search", response_model=UserSearchResponse)
async def search_user_by_email(
    email: str = Query(..., min_length=1),
    current_user: dict = Depends(get_current_user)
):
    """Search registered user by exact email. Requires caller to be an owner of at least one project."""
    # Check if caller is an owner of ANY project
    projects_ref = db.collection("projects")
    query = projects_ref.where("collaboratorUids", "array_contains", current_user["uid"])
    docs = query.stream()
    
    is_owner_anywhere = False
    for doc in docs:
        p_data = doc.to_dict()
        for collab in p_data.get("collaborators", []):
            if collab.get("uid") == current_user["uid"] and collab.get("role") == "owner":
                is_owner_anywhere = True
                break
        if is_owner_anywhere:
            break

    if not is_owner_anywhere:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "User search is restricted to project owners.",
                "code": "not_project_owner",
                "fields": None,
            }
        )

    email_norm = email.strip().lower()
    users_ref = db.collection("users")
    user_docs = users_ref.where("emailNormalized", "==", email_norm).limit(1).stream()
    
    user_match = None
    for u in user_docs:
        user_match = u.to_dict()
        break

    if not user_match:
        raise HTTPException(
            status_code=404,
            detail={
                "error": f"No registered user found with email '{email}'",
                "code": "not_found",
                "fields": None,
            }
        )

    return {
        "uid": user_match.get("uid"),
        "email": user_match.get("email"),
        "displayName": user_match.get("displayName") or None,
    }


@router.post("/projects/{id}/collaborators", response_model=List[CollaboratorItem], status_code=status.HTTP_201_CREATED)
async def add_collaborator(
    id: str,
    body: CollaboratorAdd,
    project: dict = Depends(require_role("owner"))
):
    """Add a collaborator to the project. Requires owner role."""
    project_ref = db.collection("projects").document(id)

    @firestore.transactional
    def _add_collab_tx(transaction):
        snapshot = project_ref.get(transaction=transaction)
        if not snapshot.exists:
            raise HTTPException(status_code=404, detail={"error": "Project not found", "code": "not_found", "fields": None})
        
        p = snapshot.to_dict()
        collabs = list(p.get("collaborators", []))
        uids = list(p.get("collaboratorUids", []))
        
        if len(collabs) >= MAX_COLLABORATORS:
            raise HTTPException(
                status_code=409,
                detail={
                    "error": f"Project cannot exceed {MAX_COLLABORATORS} collaborators",
                    "code": "collaborator_limit",
                    "fields": None,
                }
            )
        
        if any(c.get("uid") == body.uid for c in collabs):
            raise HTTPException(
                status_code=409,
                detail={
                    "error": f"User '{body.uid}' is already a collaborator on this project",
                    "code": "collaborator_exists",
                    "fields": None,
                }
            )

        collabs.append({"uid": body.uid, "role": body.role})
        if body.uid not in uids:
            uids.append(body.uid)

        transaction.update(project_ref, {
            "collaborators": collabs,
            "collaboratorUids": uids,
        })
        return collabs

    transaction = db.transaction()
    updated_collabs = _add_collab_tx(transaction)
    return [{"uid": c["uid"], "role": c["role"]} for c in updated_collabs]


@router.put("/projects/{id}/collaborators/{uid}", response_model=List[CollaboratorItem])
async def update_collaborator_role(
    id: str,
    uid: str,
    body: CollaboratorUpdate,
    project: dict = Depends(require_role("owner"))
):
    """Change a collaborator's role. Protects last owner from demotion."""
    project_ref = db.collection("projects").document(id)

    @firestore.transactional
    def _update_collab_tx(transaction):
        snapshot = project_ref.get(transaction=transaction)
        if not snapshot.exists:
            raise HTTPException(status_code=404, detail={"error": "Project not found", "code": "not_found", "fields": None})
        
        p = snapshot.to_dict()
        collabs = list(p.get("collaborators", []))
        
        target = next((c for c in collabs if c.get("uid") == uid), None)
        if not target:
            raise HTTPException(
                status_code=404,
                detail={"error": f"Collaborator '{uid}' not found on this project", "code": "not_found", "fields": None}
            )
        
        # Check if demoting the last remaining owner
        if target.get("role") == "owner" and body.role != "owner":
            owner_count = sum(1 for c in collabs if c.get("role") == "owner")
            if owner_count <= 1:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "Cannot demote the last remaining owner of the project.",
                        "code": "last_owner",
                        "fields": None,
                    }
                )

        target["role"] = body.role
        transaction.update(project_ref, {"collaborators": collabs})
        return collabs

    transaction = db.transaction()
    updated_collabs = _update_collab_tx(transaction)
    return [{"uid": c["uid"], "role": c["role"]} for c in updated_collabs]


@router.delete("/projects/{id}/collaborators/{uid}", response_model=List[CollaboratorItem])
async def remove_collaborator(
    id: str,
    uid: str,
    project: dict = Depends(require_role("owner"))
):
    """Remove a collaborator. Protects last owner from deletion."""
    project_ref = db.collection("projects").document(id)

    @firestore.transactional
    def _remove_collab_tx(transaction):
        snapshot = project_ref.get(transaction=transaction)
        if not snapshot.exists:
            raise HTTPException(status_code=404, detail={"error": "Project not found", "code": "not_found", "fields": None})
        
        p = snapshot.to_dict()
        collabs = list(p.get("collaborators", []))
        uids = list(p.get("collaboratorUids", []))
        
        target = next((c for c in collabs if c.get("uid") == uid), None)
        if not target:
            raise HTTPException(
                status_code=404,
                detail={"error": f"Collaborator '{uid}' not found on this project", "code": "not_found", "fields": None}
            )
        
        if target.get("role") == "owner":
            owner_count = sum(1 for c in collabs if c.get("role") == "owner")
            if owner_count <= 1:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "Cannot remove the last remaining owner of the project.",
                        "code": "last_owner",
                        "fields": None,
                    }
                )

        collabs = [c for c in collabs if c.get("uid") != uid]
        uids = [u for u in uids if u != uid]

        transaction.update(project_ref, {
            "collaborators": collabs,
            "collaboratorUids": uids,
        })
        return collabs

    transaction = db.transaction()
    updated_collabs = _remove_collab_tx(transaction)
    return [{"uid": c["uid"], "role": c["role"]} for c in updated_collabs]
