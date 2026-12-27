"""FastAPI application for parsing and crash-testing policy rules."""

from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from google.genai.errors import APIError
from postgrest.exceptions import APIError as PostgrestAPIError
from pydantic import BaseModel, Field

if __package__:
    from .db import SupabaseConfigurationError, get_recent_tests, save_crash_test
    from .engine import generate_crowd, run_crash_test
    from .parser import parse_rule_to_conditions
else:
    from db import SupabaseConfigurationError, get_recent_tests, save_crash_test
    from engine import generate_crowd, run_crash_test
    from parser import parse_rule_to_conditions


class ParseRequest(BaseModel):
    rule_text: str = Field(min_length=1)


class CrashTestRequest(BaseModel):
    rule_type: str = Field(min_length=1)
    conditions: list[dict[str, Any]]
    ambiguities: list[str] = Field(default_factory=list)
    rule_text: str = ""
    is_patch: bool = False


app = FastAPI(title="RuleCrash API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/api/parse")
def parse_rule(request: ParseRequest) -> dict[str, Any]:
    try:
        return parse_rule_to_conditions(request.rule_text)
    except APIError as error:
        detail = error.message or "The provider returned no error details."
        raise HTTPException(
            status_code=502,
            detail=f"Gemini API request failed ({error.code}): {detail}",
        ) from error


@app.post("/api/crash-test")
def crash_test(request: CrashTestRequest) -> dict[str, Any]:
    people = generate_crowd(request.rule_type)
    result = run_crash_test(people, request.conditions, request.ambiguities)
    try:
        save_crash_test(
            request.rule_text,
            request.conditions,
            result["summary"],
            request.is_patch,
        )
    except SupabaseConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except PostgrestAPIError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Supabase request failed: {error}",
        ) from error
    return result


@app.get("/api/history")
def get_history(limit: int = Query(default=5, ge=1, le=100)) -> dict[str, Any]:
    try:
        tests = get_recent_tests(limit)
    except SupabaseConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except PostgrestAPIError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Supabase request failed: {error}",
        ) from error
    return {"tests": tests}


@app.get("/api/samples")
def get_samples() -> dict[str, Any]:
    return {
        "samples": [
            {
                "name": "Scholarship Policy",
                "rule_text": "Students with family income below ₹2.5 lakh and 75% attendance are eligible.",
                "conditions": [
                    {"id": "income", "field": "income", "operator": "<", "value": 250000, "unit": "₹", "enabled": True},
                    {"id": "attendance", "field": "attendance", "operator": ">=", "value": 75, "unit": "%", "enabled": True},
                ],
                "ambiguities": [],
            },
            {
                "name": "Hostel Curfew",
                "rule_text": "Residents must return to the hostel by 10:00 PM. Late entry requires prior written permission.",
                "conditions": [
                    {"id": "curfew", "field": "curfew_hour", "operator": "<=", "value": 22, "unit": "hour", "enabled": True},
                    {"id": "permission", "field": "late_entry_permission", "operator": "==", "value": True, "unit": "", "enabled": True},
                ],
                "ambiguities": ["The policy does not define the process for late-entry permission."],
            },
            {
                "name": "Refund Policy",
                "rule_text": "Refunds are available within 14 days of purchase if the product is unused and in its original packaging.",
                "conditions": [
                    {"id": "days", "field": "days_since_purchase", "operator": "<=", "value": 14, "unit": "days", "enabled": True},
                    {"id": "unused", "field": "product_unused", "operator": "==", "value": True, "unit": "", "enabled": True},
                    {"id": "packaging", "field": "original_packaging", "operator": "==", "value": True, "unit": "", "enabled": True},
                ],
                "ambiguities": [],
            },
        ]
    }
