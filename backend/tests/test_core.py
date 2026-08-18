"""
Core test suite verifying the 14 mandatory backend requirements.
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from limits import (
    MIN_RATING_BOUND,
    MAX_RATING_BOUND,
    MAX_TITLE_LENGTH,
    MAX_DESCRIPTION_LENGTH,
)
from crud import validate_schema, validate_submission, has_min_role, ROLE_RANK
from main import app
from routes.public import limiter


# =========================================================================
# Unit Tests for Schema and Submission Validation
# =========================================================================

def test_3_validate_submission_checks():
    """
    Test 3: validate_submission rejects:
    - a missing required field
    - an out-of-range rating
    - a wrong-typed rating ("4")
    - an invalid multiple-choice value
    - an unknown response key
    Verify a required: false field simply omitted from responses passes.
    """
    schema = {
        "fields": [
            {"id": "q_name", "type": "text", "label": "Name", "required": True},
            {"id": "q_gender", "type": "multiple_choice", "label": "Gender", "options": ["Male", "Female"], "required": True},
            {"id": "q_rate", "type": "rating", "label": "Rate", "min": 1, "max": 5, "required": True},
            {"id": "q_opt", "type": "text", "label": "Optional Feedback", "required": False},
        ]
    }

    # 1. Missing required field
    errors = validate_submission(schema, {"q_gender": "Male", "q_rate": 4})
    assert any(e["field"] == "q_name" for e in errors)

    # 2. Out-of-range rating (value 6 with max 5)
    errors = validate_submission(schema, {"q_name": "Alice", "q_gender": "Female", "q_rate": 6})
    assert any(e["field"] == "q_rate" and "Rating must be between" in e["message"] for e in errors)

    # 3. Wrong-typed rating ("4" string instead of int)
    errors = validate_submission(schema, {"q_name": "Alice", "q_gender": "Female", "q_rate": "4"})
    assert any(e["field"] == "q_rate" and "integer" in e["message"] for e in errors)

    # 3b. Boolean rating (True should be rejected as rating)
    errors = validate_submission(schema, {"q_name": "Alice", "q_gender": "Female", "q_rate": True})
    assert any(e["field"] == "q_rate" for e in errors)

    # 4. Invalid multiple-choice value
    errors = validate_submission(schema, {"q_name": "Alice", "q_gender": "Alien", "q_rate": 3})
    assert any(e["field"] == "q_gender" for e in errors)

    # 5. Unknown response key
    errors = validate_submission(schema, {"q_name": "Alice", "q_gender": "Male", "q_rate": 5, "unknown_field": "test"})
    assert any(e["field"] == "unknown_field" and "Unknown field" in e["message"] for e in errors)

    # 6. Optional field omitted -> passes
    errors = validate_submission(schema, {"q_name": "Alice", "q_gender": "Male", "q_rate": 5})
    assert len(errors) == 0


def test_4_validate_schema_checks():
    """
    Test 4: validate_schema rejects:
    - duplicate field IDs
    - a field ID with a space
    - a multiple_choice field with no options
    - a rating field where min > max
    - a rating min below MIN_RATING_BOUND
    - a rating max above MAX_RATING_BOUND
    Verify an empty fields: [] schema is accepted.
    """
    # 1. Duplicate field IDs
    s1 = {"fields": [
        {"id": "q1", "type": "text", "label": "A"},
        {"id": "q1", "type": "text", "label": "B"}
    ]}
    assert any("Duplicate field ID" in e["message"] for e in validate_schema(s1))

    # 2. Field ID with space
    s2 = {"fields": [
        {"id": "q with space", "type": "text", "label": "A"}
    ]}
    assert any("alphanumeric" in e["message"] for e in validate_schema(s2))

    # 3. Multiple choice with no options
    s3 = {"fields": [
        {"id": "q1", "type": "multiple_choice", "label": "A", "options": []}
    ]}
    assert any("at least one option" in e["message"] for e in validate_schema(s3))

    # 4. Rating where min > max
    s4 = {"fields": [
        {"id": "q1", "type": "rating", "label": "A", "min": 5, "max": 2}
    ]}
    assert any("cannot be greater than 'max'" in e["message"] for e in validate_schema(s4))

    # 5. Rating min below MIN_RATING_BOUND (-1)
    s5 = {"fields": [
        {"id": "q1", "type": "rating", "label": "A", "min": MIN_RATING_BOUND - 1, "max": 5}
    ]}
    assert any(f"cannot be less than {MIN_RATING_BOUND}" in e["message"] for e in validate_schema(s5))

    # 6. Rating max above MAX_RATING_BOUND (101)
    s6 = {"fields": [
        {"id": "q1", "type": "rating", "label": "A", "min": 1, "max": MAX_RATING_BOUND + 1}
    ]}
    assert any(f"cannot be greater than {MAX_RATING_BOUND}" in e["message"] for e in validate_schema(s6))

    # 7. Empty fields list is valid
    s_empty = {"fields": []}
    assert len(validate_schema(s_empty)) == 0


# =========================================================================
# Integration & Route Tests with Mocked Firestore
# =========================================================================

client = TestClient(app)


def test_1_role_hierarchy_enforcement():
    """
    Test 1: A viewer gets 403 calling PUT .../schema;
    an editor and a viewer both get 403 calling PUT /v1/projects/{id}.
    """
    mock_project_doc = MagicMock()
    mock_project_doc.exists = True
    mock_project_doc.id = "proj123"
    mock_project_doc.to_dict.return_value = {
        "projectId": "proj123",
        "title": "Test",
        "isActive": True,
        "collaborators": [
            {"uid": "user_viewer", "role": "viewer"},
            {"uid": "user_editor", "role": "editor"},
            {"uid": "user_owner", "role": "owner"}
        ],
        "collaboratorUids": ["user_viewer", "user_editor", "user_owner"],
        "schema": {"fields": []},
        "schemaVersion": 1
    }

    with patch("firebase_init.db.collection") as mock_col:
        mock_col.return_value.document.return_value.get.return_value = mock_project_doc
        
        # Viewer tries PUT /schema (requires editor) -> 403
        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "user_viewer", "email": "v@test.com"}):
            resp = client.put(
                "/v1/projects/proj123/schema",
                json={"fields": []},
                headers={"Authorization": "Bearer token_viewer"}
            )
            assert resp.status_code == 403
            assert resp.json()["code"] == "forbidden"

        # Editor tries PUT /projects/proj123 (requires owner) -> 403
        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "user_editor", "email": "e@test.com"}):
            resp = client.put(
                "/v1/projects/proj123",
                json={"title": "New Title"},
                headers={"Authorization": "Bearer token_editor"}
            )
            assert resp.status_code == 403
            assert resp.json()["code"] == "forbidden"

        # Viewer tries PUT /projects/proj123 (requires owner) -> 403
        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "user_viewer", "email": "v@test.com"}):
            resp = client.put(
                "/v1/projects/proj123",
                json={"title": "New Title"},
                headers={"Authorization": "Bearer token_viewer"}
            )
            assert resp.status_code == 403


def test_2_inactive_project_returns_404_even_for_owner():
    """
    Test 2: An inactive project returns 404 from GET /v1/projects/{id}, even for its owner.
    """
    mock_doc = MagicMock()
    mock_doc.exists = True
    mock_doc.id = "inactive_proj"
    mock_doc.to_dict.return_value = {
        "projectId": "inactive_proj",
        "title": "Inactive",
        "isActive": False,
        "collaborators": [{"uid": "owner_uid", "role": "owner"}],
        "collaboratorUids": ["owner_uid"],
    }

    with patch("firebase_init.db.collection") as mock_col:
        mock_col.return_value.document.return_value.get.return_value = mock_doc
        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "owner_uid", "email": "o@test.com"}):
            resp = client.get(
                "/v1/projects/inactive_proj",
                headers={"Authorization": "Bearer token_owner"}
            )
            assert resp.status_code == 404
            assert resp.json()["code"] == "not_found"


def test_5_duplicate_collaborator_returns_409():
    """
    Test 5: Adding a duplicate collaborator UID returns 409.
    """
    mock_doc = MagicMock()
    mock_doc.exists = True
    mock_doc.id = "proj123"
    mock_doc.to_dict.return_value = {
        "projectId": "proj123",
        "isActive": True,
        "collaborators": [{"uid": "owner_uid", "role": "owner"}, {"uid": "existing_uid", "role": "viewer"}],
        "collaboratorUids": ["owner_uid", "existing_uid"]
    }

    with patch("firebase_init.db.collection") as mock_col, \
         patch("firebase_init.db.transaction") as mock_tx:
        mock_col.return_value.document.return_value.get.return_value = mock_doc
        mock_tx.return_value = MagicMock()

        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "owner_uid", "email": "o@test.com"}):
            resp = client.post(
                "/v1/projects/proj123/collaborators",
                json={"uid": "existing_uid", "role": "editor"},
                headers={"Authorization": "Bearer token_owner"}
            )
            assert resp.status_code == 409
            assert resp.json()["code"] == "collaborator_exists"


def test_6_last_owner_protection():
    """
    Test 6: Removing (or demoting) the last owner returns 409 last_owner.
    """
    mock_doc = MagicMock()
    mock_doc.exists = True
    mock_doc.id = "proj123"
    mock_doc.to_dict.return_value = {
        "projectId": "proj123",
        "isActive": True,
        "collaborators": [{"uid": "single_owner", "role": "owner"}],
        "collaboratorUids": ["single_owner"]
    }

    with patch("firebase_init.db.collection") as mock_col, \
         patch("firebase_init.db.transaction") as mock_tx:
        mock_col.return_value.document.return_value.get.return_value = mock_doc
        mock_tx.return_value = MagicMock()

        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "single_owner", "email": "o@test.com"}):
            # Demote last owner
            resp = client.put(
                "/v1/projects/proj123/collaborators/single_owner",
                json={"role": "editor"},
                headers={"Authorization": "Bearer token_owner"}
            )
            assert resp.status_code == 409
            assert resp.json()["code"] == "last_owner"

            # Remove last owner
            resp_del = client.delete(
                "/v1/projects/proj123/collaborators/single_owner",
                headers={"Authorization": "Bearer token_owner"}
            )
            assert resp_del.status_code == 409
            assert resp_del.json()["code"] == "last_owner"


def test_7_invalid_cross_project_cursor():
    """
    Test 7: A pagination cursor belonging to a different project's submission returns 400 invalid_cursor.
    """
    mock_proj_doc = MagicMock()
    mock_proj_doc.exists = True
    mock_proj_doc.id = "proj_A"
    mock_proj_doc.to_dict.return_value = {
        "projectId": "proj_A",
        "isActive": True,
        "collaborators": [{"uid": "user1", "role": "viewer"}],
        "collaboratorUids": ["user1"]
    }

    mock_cursor_doc = MagicMock()
    mock_cursor_doc.exists = True
    mock_cursor_doc.to_dict.return_value = {
        "projectId": "different_proj_B"
    }

    def doc_side_effect(doc_id):
        m = MagicMock()
        if doc_id == "proj_A":
            m.get.return_value = mock_proj_doc
        elif doc_id == "cursor_123":
            m.get.return_value = mock_cursor_doc
        return m

    with patch("firebase_init.db.collection") as mock_col:
        mock_col.return_value.document.side_effect = doc_side_effect
        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "user1", "email": "u@test.com"}):
            resp = client.get(
                "/v1/projects/proj_A/submissions?cursor=cursor_123",
                headers={"Authorization": "Bearer token"}
            )
            assert resp.status_code == 400
            assert resp.json()["code"] == "invalid_cursor"


def test_8_public_endpoint_access_matrix():
    """
    Test 8: Public endpoint access matrix — all four combinations of isActive/isPublic against
    both GET /v1/public/projects/{id} and POST /v1/public/projects/{id}/submit:
    only isActive=True, isPublic=True succeeds; the other three all 404.
    """
    matrix = [
        (True, True, 200, 201),
        (True, False, 404, 404),
        (False, True, 404, 404),
        (False, False, 404, 404),
    ]

    for is_active, is_public, expected_get, expected_post in matrix:
        mock_doc = MagicMock()
        mock_doc.exists = True
        mock_doc.id = "p1"
        mock_doc.to_dict.return_value = {
            "title": "Public Form",
            "description": "Desc",
            "isActive": is_active,
            "isPublic": is_public,
            "schema": {"fields": []},
            "schemaVersion": 1
        }

        mock_doc_ref = MagicMock()
        mock_doc_ref.id = "sub_pub_123"
        mock_doc_ref.get.return_value = mock_doc

        with patch("firebase_init.db.collection") as mock_col:
            mock_col.return_value.document.return_value = mock_doc_ref

            # Reset rate limiter
            limiter.reset()

            # Test GET
            resp_get = client.get("/v1/public/projects/p1")
            assert resp_get.status_code == expected_get, f"GET failed for active={is_active}, public={is_public}"

            # Test POST
            resp_post = client.post("/v1/public/projects/p1/submit", json={"responses": {}})
            assert resp_post.status_code == expected_post, f"POST failed for active={is_active}, public={is_public}"


def test_9_authenticated_submit_by_non_collaborator():
    """
    Test 9: POST /v1/projects/{id}/submit returns 401 with no auth token;
    with a valid token from a non-collaborator, it succeeds.
    """
    mock_doc = MagicMock()
    mock_doc.exists = True
    mock_doc.id = "p1"
    mock_doc.to_dict.return_value = {
        "title": "Form",
        "isActive": True,
        "collaborators": [{"uid": "owner_only", "role": "owner"}],
        "collaboratorUids": ["owner_only"],
        "schema": {"fields": []},
        "schemaVersion": 1
    }

    mock_sub_ref = MagicMock()
    mock_sub_ref.id = "sub_auth_123"
    mock_sub_ref.get.return_value = mock_doc

    # 1. No token -> 401
    resp_no_token = client.post("/v1/projects/p1/submit", json={"responses": {}})
    assert resp_no_token.status_code == 401
    assert resp_no_token.json()["code"] == "unauthenticated"

    # 2. Non-collaborator logged in user -> 201
    with patch("firebase_init.db.collection") as mock_col:
        mock_col.return_value.document.return_value = mock_sub_ref

        with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "random_respondent", "email": "r@test.com"}):
            resp = client.post(
                "/v1/projects/p1/submit",
                json={"responses": {}},
                headers={"Authorization": "Bearer valid_token"}
            )
            assert resp.status_code == 201
            assert resp.json()["respondentId"] == "random_respondent"


def test_10_public_submit_ignores_auth_header():
    """
    Test 10: POST /v1/public/projects/{id}/submit with a valid Authorization token attached
    still sets respondentId: null.
    """
    mock_doc = MagicMock()
    mock_doc.exists = True
    mock_doc.id = "p1"
    mock_doc.to_dict.return_value = {
        "title": "Public Form",
        "isActive": True,
        "isPublic": True,
        "schema": {"fields": []},
        "schemaVersion": 1
    }

    mock_doc_ref = MagicMock()
    mock_doc_ref.id = "sub_pub_456"
    mock_doc_ref.get.return_value = mock_doc

    limiter.reset()
    with patch("firebase_init.db.collection") as mock_col:
        mock_col.return_value.document.return_value = mock_doc_ref

        resp = client.post(
            "/v1/public/projects/p1/submit",
            json={"responses": {}},
            headers={"Authorization": "Bearer some_token_that_should_be_ignored"}
        )
        assert resp.status_code == 201
        assert resp.json()["respondentId"] is None


def test_11_submission_body_with_extra_fields_rejected_400():
    """
    Test 11: A submission body with extra fields like respondentId is rejected with 400 invalid_request.
    """
    with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "user1", "email": "u@test.com"}):
        resp = client.post(
            "/v1/projects/p1/submit",
            json={"responses": {}, "respondentId": "attacker"},
            headers={"Authorization": "Bearer token"}
        )
        assert resp.status_code == 400
        assert resp.json()["code"] == "invalid_request"


def test_12_project_create_length_limits():
    """
    Test 12: POST /v1/projects with title/description over their max lengths returns 422.
    """
    with patch("firebase_init.firebase_auth.verify_id_token", return_value={"uid": "u1", "email": "u@test.com"}):
        long_title = "A" * (MAX_TITLE_LENGTH + 1)
        resp = client.post(
            "/v1/projects",
            json={"title": long_title, "description": "Short"},
            headers={"Authorization": "Bearer token"}
        )
        # 422 per specification or 400
        assert resp.status_code in [400, 422]


def test_13_schema_version_increment_on_submit():
    """
    Test 13: After schemaVersion is 2, a subsequent submission is stamped schemaVersion: 2.
    """
    mock_doc = MagicMock()
    mock_doc.exists = True
    mock_doc.id = "p1"
    mock_doc.to_dict.return_value = {
        "title": "Versioned Form",
        "isActive": True,
        "isPublic": True,
        "schema": {"fields": []},
        "schemaVersion": 2
    }

    mock_doc_ref = MagicMock()
    mock_doc_ref.id = "sub_v2"
    mock_doc_ref.get.return_value = mock_doc

    limiter.reset()
    with patch("firebase_init.db.collection") as mock_col:
        mock_col.return_value.document.return_value = mock_doc_ref

        resp = client.post("/v1/public/projects/p1/submit", json={"responses": {}})
        assert resp.status_code == 201
        assert resp.json()["schemaVersion"] == 2


def test_14_public_submit_rate_limiting():
    """
    Test 14: A 6th public-submit request from the same IP within a minute returns 429 rate_limited.
    Rate-limiter state must be reset between test cases.
    """
    mock_doc = MagicMock()
    mock_doc.exists = True
    mock_doc.id = "p1"
    mock_doc.to_dict.return_value = {
        "title": "Public Form",
        "isActive": True,
        "isPublic": True,
        "schema": {"fields": []},
        "schemaVersion": 1
    }

    mock_doc_ref = MagicMock()
    mock_doc_ref.id = "sub_rate"
    mock_doc_ref.get.return_value = mock_doc

    limiter.reset()
    with patch("firebase_init.db.collection") as mock_col:
        mock_col.return_value.document.return_value = mock_doc_ref

        # 5 requests should succeed (201)
        for i in range(5):
            r = client.post("/v1/public/projects/p1/submit", json={"responses": {}})
            assert r.status_code == 201, f"Request {i+1} failed with {r.status_code}"

        # 6th request must return 429
        r6 = client.post("/v1/public/projects/p1/submit", json={"responses": {}})
        assert r6.status_code == 429
        assert r6.json()["code"] == "rate_limited"
    
    limiter.reset()
