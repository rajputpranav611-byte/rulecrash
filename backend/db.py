"""Supabase persistence for crash-test history."""

import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from supabase import Client, create_client


_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_ROOT / ".env")
load_dotenv(Path(__file__).resolve().parent / ".env", override=False)


class SupabaseConfigurationError(RuntimeError):
    """Raised when the Supabase connection settings are missing."""


@lru_cache(maxsize=1)
def _get_client() -> Client:
    supabase_url = os.getenv("SUPABASE_URL")
    anon_key = os.getenv("SUPABASE_ANON_KEY")
    if not supabase_url or not anon_key:
        raise SupabaseConfigurationError(
            "SUPABASE_URL and SUPABASE_ANON_KEY must be configured in .env."
        )
    return create_client(supabase_url, anon_key)


def save_crash_test(
    rule_text: str,
    conditions: list[dict[str, Any]],
    counts: dict[str, int],
    is_patch: bool,
) -> None:
    """Persist a single completed run in the crash_tests table."""
    row = {
        "rule_text": rule_text,
        "conditions": conditions,
        "counts": counts,
        "is_patch": is_patch,
    }
    _get_client().table("crash_tests").insert(row).execute()


def get_recent_tests(limit: int = 5) -> list[dict[str, Any]]:
    """Return the most recent saved runs, newest first."""
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 100:
        raise ValueError("limit must be an integer between 1 and 100.")

    response = (
        _get_client()
        .table("crash_tests")
        .select("id,rule_text,conditions,counts,is_patch,created_at")
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    return response.data
