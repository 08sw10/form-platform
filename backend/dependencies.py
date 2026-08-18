"""
FastAPI route dependencies for authentication and role-based access control.
"""

from typing import Any, Callable, Dict, Optional
from fastapi import Depends, Header, HTTPException, Request
from google.cloud import firestore
from firebase_init import firebase_auth, db
from crud import has_min_role


async def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(None)
) -> Dict[str, Any]:
    """
    Verifies Firebase Bearer token and upserts the user profile in Firestore.
    Raises 401 unauthenticated if token is invalid or missing.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail={
                "error": "Authentication required. Missing or malformed Bearer token.",
                "code": "unauthenticated",
                "fields": None,
            }
        )

    token = authorization.split("Bearer ")[1].strip()
    try:
        decoded_token = firebase_auth.verify_id_token(token)
        uid = decoded_token.get("uid")
        email = decoded_token.get("email", "")
        display_name = decoded_token.get("name", "") or decoded_token.get("displayName", "")
        
        # Upsert users collection (create-or-update)
        user_ref = db.collection("users").document(uid)
        email_normalized = email.strip().lower() if email else ""
        user_ref.set({
            "uid": uid,
            "email": email,
            "emailNormalized": email_normalized,
            "displayName": display_name,
        }, merge=True)

        return {
            "uid": uid,
            "email": email,
            "emailNormalized": email_normalized,
            "displayName": display_name,
        }
    except Exception as e:
        raise HTTPException(
            status_code=401,
            detail={
                "error": f"Invalid or expired authentication token: {str(e)}",
                "code": "unauthenticated",
                "fields": None,
            }
        )


def require_role(min_role: str = "viewer") -> Callable:
    """
    FastAPI dependency factory enforcing role hierarchy (owner > editor > viewer).
    Also guarantees that inactive (soft-deleted) projects always return 404.
    """
    async def _role_checker(
        id: str,
        current_user: Dict[str, Any] = Depends(get_current_user)
    ) -> Dict[str, Any]:
        project_ref = db.collection("projects").document(id)
        doc = project_ref.get()
        
        if not doc.exists:
            raise HTTPException(
                status_code=404,
                detail={
                    "error": f"Project '{id}' not found",
                    "code": "not_found",
                    "fields": None,
                }
            )
        
        project = doc.to_dict()
        project["projectId"] = doc.id
        
        # Inactive check: 404 regardless of role
        if not project.get("isActive", True):
            raise HTTPException(
                status_code=404,
                detail={
                    "error": f"Project '{id}' not found",
                    "code": "not_found",
                    "fields": None,
                }
            )
        
        # Role hierarchy check
        if not has_min_role(project, current_user["uid"], min_role):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": f"Insufficient permissions. Requires '{min_role}' role or higher.",
                    "code": "forbidden",
                    "fields": None,
                }
            )
        
        return project

    return _role_checker
