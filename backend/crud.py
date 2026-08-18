"""
CRUD operations, Firestore transactions, schema & submission validation, and helpers.
"""

import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from google.cloud import firestore
from limits import (
    MAX_SCHEMA_FIELDS,
    MAX_OPTIONS_PER_FIELD,
    MAX_LABEL_LENGTH,
    MAX_OPTION_LENGTH,
    MAX_TEXT_RESPONSE_LENGTH,
    MAX_COLLABORATORS,
    MIN_RATING_BOUND,
    MAX_RATING_BOUND,
    FIELD_ID_PATTERN,
)
from firebase_init import db

ROLE_RANK = {"owner": 3, "editor": 2, "viewer": 1}


def format_iso_timestamp(ts: Any) -> str:
    """Serializes a datetime or Firestore Timestamp to an ISO-8601 UTC string."""
    if ts is None:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if hasattr(ts, "to_datetime"):
        dt = ts.to_datetime()
    elif isinstance(ts, datetime):
        dt = ts
    elif isinstance(ts, str):
        return ts
    else:
        return str(ts)
    
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def has_min_role(project: dict, uid: str, min_role: str) -> bool:
    """Checks if a user has at least the required role rank on a project."""
    collaborators = project.get("collaborators", [])
    collab = next((c for c in collaborators if c.get("uid") == uid), None)
    if not collab:
        return False
    user_rank = ROLE_RANK.get(collab.get("role"), 0)
    required_rank = ROLE_RANK.get(min_role, 0)
    return user_rank >= required_rank


def validate_schema(schema: dict) -> List[Dict[str, str]]:
    """
    Validates a project schema. Returns list of error dicts [{"field": ..., "message": ...}].
    Empty list means valid.
    """
    errors: List[Dict[str, str]] = []
    
    if not isinstance(schema, dict):
        return [{"field": "schema", "message": "Schema must be an object"}]
    
    fields = schema.get("fields")
    if fields is None:
        return [{"field": "fields", "message": "Schema must have a 'fields' array"}]
    
    if not isinstance(fields, list):
        return [{"field": "fields", "message": "'fields' must be a list"}]
    
    if len(fields) > MAX_SCHEMA_FIELDS:
        errors.append({
            "field": "fields",
            "message": f"Schema cannot exceed {MAX_SCHEMA_FIELDS} fields"
        })
        return errors
    
    seen_ids = set()
    field_pattern = re.compile(FIELD_ID_PATTERN)
    
    for idx, f in enumerate(fields):
        if not isinstance(f, dict):
            errors.append({"field": f"fields[{idx}]", "message": "Field definition must be an object"})
            continue
        
        field_id = f.get("id")
        field_type = f.get("type")
        label = f.get("label")
        
        # Check required metadata
        if not field_id or not isinstance(field_id, str):
            errors.append({"field": f"fields[{idx}].id", "message": "Field 'id' is required and must be a non-empty string"})
        else:
            if not field_pattern.match(field_id):
                errors.append({
                    "field": field_id,
                    "message": "Field 'id' can only contain alphanumeric characters and underscores"
                })
            if field_id in seen_ids:
                errors.append({
                    "field": field_id,
                    "message": f"Duplicate field ID '{field_id}'"
                })
            seen_ids.add(field_id)
        
        err_key = field_id if (field_id and isinstance(field_id, str)) else f"fields[{idx}]"
        
        if not label or not isinstance(label, str):
            errors.append({"field": err_key, "message": "Field 'label' is required and must be a non-empty string"})
        elif len(label) > MAX_LABEL_LENGTH:
            errors.append({"field": err_key, "message": f"Field label exceeds maximum length of {MAX_LABEL_LENGTH}"})
        
        if field_type not in ["text", "multiple_choice", "rating"]:
            errors.append({"field": err_key, "message": f"Invalid field type '{field_type}'"})
            continue
        
        # Validate required flag
        if "required" in f and not isinstance(f["required"], bool):
            errors.append({"field": err_key, "message": "'required' must be a boolean"})
        
        # Type-specific validation
        if field_type == "multiple_choice":
            options = f.get("options")
            if not options or not isinstance(options, list) or len(options) == 0:
                errors.append({"field": err_key, "message": "Multiple choice fields must have at least one option"})
            else:
                if len(options) > MAX_OPTIONS_PER_FIELD:
                    errors.append({"field": err_key, "message": f"Cannot have more than {MAX_OPTIONS_PER_FIELD} options"})
                seen_opts = set()
                for opt in options:
                    if not isinstance(opt, str) or not opt.strip():
                        errors.append({"field": err_key, "message": "Options must be non-empty strings"})
                    elif len(opt) > MAX_OPTION_LENGTH:
                        errors.append({"field": err_key, "message": f"Option exceeds maximum length of {MAX_OPTION_LENGTH}"})
                    elif opt in seen_opts:
                        errors.append({"field": err_key, "message": f"Duplicate option '{opt}'"})
                    seen_opts.add(opt)
        
        elif field_type == "rating":
            min_val = f.get("min")
            max_val = f.get("max")
            
            # Check integer types explicitly (bool is an int in Python, so exclude bool)
            if min_val is None or not isinstance(min_val, int) or isinstance(min_val, bool):
                errors.append({"field": err_key, "message": "Rating field 'min' must be an integer"})
            if max_val is None or not isinstance(max_val, int) or isinstance(max_val, bool):
                errors.append({"field": err_key, "message": "Rating field 'max' must be an integer"})
            
            if isinstance(min_val, int) and not isinstance(min_val, bool) and isinstance(max_val, int) and not isinstance(max_val, bool):
                if min_val < MIN_RATING_BOUND:
                    errors.append({"field": err_key, "message": f"Rating min bound cannot be less than {MIN_RATING_BOUND}"})
                if max_val > MAX_RATING_BOUND:
                    errors.append({"field": err_key, "message": f"Rating max bound cannot be greater than {MAX_RATING_BOUND}"})
                if min_val > max_val:
                    errors.append({"field": err_key, "message": "Rating 'min' cannot be greater than 'max'"})

    return errors


def validate_submission(schema: dict, responses: dict) -> List[Dict[str, str]]:
    """
    Validates submission responses against project schema.
    Returns list of error dicts [{"field": ..., "message": ...}].
    """
    errors: List[Dict[str, str]] = []
    
    if not isinstance(responses, dict):
        return [{"field": "responses", "message": "Responses must be a key-value object"}]
    
    fields = schema.get("fields", [])
    fields_map = {f["id"]: f for f in fields if isinstance(f, dict) and "id" in f}
    
    # Check for unknown fields in responses
    for resp_key in responses.keys():
        if resp_key not in fields_map:
            errors.append({"field": resp_key, "message": "Unknown field"})
    
    for field_id, field_def in fields_map.items():
        field_type = field_def.get("type")
        is_required = field_def.get("required", False)
        val = responses.get(field_id)
        
        # Check required fields
        if is_required:
            if val is None:
                errors.append({"field": field_id, "message": "Field is required"})
                continue
            if field_type == "text" and (not isinstance(val, str) or not val.strip()):
                errors.append({"field": field_id, "message": "Field is required"})
                continue
            if field_type == "multiple_choice" and (not isinstance(val, str) or val == ""):
                errors.append({"field": field_id, "message": "Field is required"})
                continue
            if field_type == "rating" and (val is None):
                errors.append({"field": field_id, "message": "Field is required"})
                continue
        
        # If optional and omitted/None, skip further checks
        if val is None:
            continue
        
        # Validate values when provided
        if field_type == "text":
            if not isinstance(val, str):
                errors.append({"field": field_id, "message": "Value must be a string"})
            elif len(val) > MAX_TEXT_RESPONSE_LENGTH:
                errors.append({"field": field_id, "message": f"Text exceeds maximum length of {MAX_TEXT_RESPONSE_LENGTH}"})
                
        elif field_type == "multiple_choice":
            if not isinstance(val, str):
                errors.append({"field": field_id, "message": "Value must be a string"})
            else:
                options = field_def.get("options", [])
                if val not in options:
                    errors.append({"field": field_id, "message": f"Invalid option '{val}'. Must be one of: {options}"})
                    
        elif field_type == "rating":
            # Must be strict integer, not float, bool, or string
            if not isinstance(val, int) or isinstance(val, bool):
                errors.append({"field": field_id, "message": "Rating value must be an integer"})
            else:
                min_val = field_def.get("min", 1)
                max_val = field_def.get("max", 5)
                if val < min_val or val > max_val:
                    errors.append({"field": field_id, "message": f"Rating must be between {min_val} and {max_val}"})

    return errors
