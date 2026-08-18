"""
FastAPI application entrypoint for Dynamic Form Collection Platform.
Configures CORS, routers, rate limiting, and global exception handlers.
"""

import os
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from dotenv import load_dotenv

load_dotenv()

# Initialize Firebase on app import
import firebase_init

from routes.public import limiter, router as public_router
from routes.projects import router as projects_router
from routes.submissions import router as submissions_router

app = FastAPI(
    title="Dynamic Form Collection Platform API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url=None
)

# Attach SlowAPI limiter state
app.state.limiter = limiter

# ---------------------------------------------------------
# CORS Configuration
# ---------------------------------------------------------
cors_env = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000")
origins = [origin.strip() for origin in cors_env.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------
# Global Exception Handlers (Standard Error Shape)
# ---------------------------------------------------------

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """
    Translates Pydantic & FastAPI validation failures into standard 400 invalid_request shape.
    Never leaks FastAPI's default {"detail": [...]} structure.
    """
    fields = []
    for e in exc.errors():
        loc_parts = e.get("loc", [])
        # Exclude "body" or "query" from field path if present
        field_path = ".".join(str(p) for p in loc_parts[1:]) if len(loc_parts) > 1 else str(loc_parts[0]) if loc_parts else "body"
        fields.append({
            "field": field_path,
            "message": e.get("msg", "Invalid value")
        })

    return JSONResponse(
        status_code=400,
        content={
            "error": "Request validation failed",
            "code": "invalid_request",
            "fields": fields
        }
    )


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    """Standardized 429 rate limit response."""
    return JSONResponse(
        status_code=429,
        content={
            "error": "Rate limit exceeded. Maximum 5 submissions per minute.",
            "code": "rate_limited",
            "fields": None
        }
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    """Standardized HTTPException response formatter."""
    if isinstance(exc.detail, dict) and "code" in exc.detail:
        return JSONResponse(status_code=exc.status_code, content=exc.detail)
    
    # Fallback to standard shape if a raw string was provided
    code_map = {
        400: "invalid_request",
        401: "unauthenticated",
        403: "forbidden",
        404: "not_found",
        409: "conflict",
        413: "payload_too_large",
        422: "unprocessable_entity",
        429: "rate_limited",
        500: "internal_error",
    }
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": str(exc.detail),
            "code": code_map.get(exc.status_code, "error"),
            "fields": None
        }
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    """Fallback 500 internal server error handler."""
    return JSONResponse(
        status_code=500,
        content={
            "error": "An unexpected internal server error occurred",
            "code": "internal_error",
            "fields": None
        }
    )


# ---------------------------------------------------------
# Health Check Endpoint
# ---------------------------------------------------------
@app.get("/health", status_code=status.HTTP_200_OK)
async def health():
    """Render health check endpoint."""
    return {"status": "ok"}


# ---------------------------------------------------------
# Routers
# ---------------------------------------------------------
app.include_router(public_router)
app.include_router(projects_router)
app.include_router(submissions_router)
