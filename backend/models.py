"""
Pydantic request and response models for the FastAPI backend.
All request models use extra="forbid" to prevent unauthorized field injections.
"""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field
from limits import MAX_TITLE_LENGTH, MAX_DESCRIPTION_LENGTH


# ---------------------------------------------------------
# Request Models (extra="forbid")
# ---------------------------------------------------------

class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(..., max_length=MAX_TITLE_LENGTH)
    description: Optional[str] = Field("", max_length=MAX_DESCRIPTION_LENGTH)


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Optional[str] = Field(None, max_length=MAX_TITLE_LENGTH)
    description: Optional[str] = Field(None, max_length=MAX_DESCRIPTION_LENGTH)
    isPublic: Optional[bool] = None


class SchemaUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fields: List[Dict[str, Any]] = Field(default_factory=list)


class CollaboratorAdd(BaseModel):
    model_config = ConfigDict(extra="forbid")
    uid: str
    role: Literal["owner", "editor", "viewer"]


class CollaboratorUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["owner", "editor", "viewer"]


class SubmissionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    responses: Dict[str, Any] = Field(default_factory=dict)


# ---------------------------------------------------------
# Response Models
# ---------------------------------------------------------

class CollaboratorItem(BaseModel):
    uid: str
    role: str


class ProjectResponse(BaseModel):
    projectId: str
    title: str
    description: str
    createdAt: str
    isActive: bool
    isPublic: bool
    schemaVersion: int
    schema: Dict[str, Any]
    collaborators: List[CollaboratorItem]


class PublicProjectResponse(BaseModel):
    title: str
    description: str
    schema: Dict[str, Any]


class SubmissionResponse(BaseModel):
    submissionId: str
    respondentId: Optional[str] = None
    schemaVersion: int
    submittedAt: str
    responses: Dict[str, Any]


class SubmissionListResponse(BaseModel):
    items: List[SubmissionResponse]
    next_cursor: Optional[str] = None


class UserSearchResponse(BaseModel):
    uid: str
    email: str
    displayName: Optional[str] = None


class ErrorDetail(BaseModel):
    field: str
    message: str


class ErrorResponse(BaseModel):
    error: str
    code: str
    fields: Optional[List[ErrorDetail]] = None
