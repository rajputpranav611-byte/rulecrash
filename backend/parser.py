"""Convert policy text into conditions that can be reviewed and edited."""

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types


_OPERATORS = {"<", "<=", ">", ">=", "==", "!="}
_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_ROOT / ".env")
load_dotenv(Path(__file__).resolve().parent / ".env", override=False)


def _validate_response(parsed: Any) -> dict[str, Any]:
    if not isinstance(parsed, dict):
        raise ValueError("The model response must be a JSON object.")

    conditions = parsed.get("conditions")
    ambiguities = parsed.get("ambiguities")
    if not isinstance(conditions, list) or not isinstance(ambiguities, list):
        raise ValueError("The model response must contain conditions and ambiguities lists.")
    if not all(isinstance(item, str) for item in ambiguities):
        raise ValueError("Every ambiguity must be a string.")

    validated_conditions = []
    for condition in conditions:
        if not isinstance(condition, dict):
            raise ValueError("Every condition must be a JSON object.")
        condition_id = condition.get("id")
        field = condition.get("field")
        operator = condition.get("operator")
        value = condition.get("value")
        unit = condition.get("unit", "")
        if not isinstance(condition_id, str) or not condition_id:
            raise ValueError("Every condition needs a non-empty string id.")
        if not isinstance(field, str) or not field:
            raise ValueError("Every condition needs a non-empty string field.")
        if not isinstance(operator, str) or operator not in _OPERATORS:
            raise ValueError(f"Unsupported condition operator: {operator!r}.")
        if isinstance(value, bool):
            pass
        elif not isinstance(value, (int, float)):
            raise ValueError("Condition values must be numbers or booleans.")
        if not isinstance(unit, str):
            raise ValueError("Condition units must be strings.")

        validated_conditions.append(
            {
                "id": condition_id,
                "field": field,
                "operator": operator,
                "value": value,
                "unit": unit,
                "enabled": True,
            }
        )

    return {"conditions": validated_conditions, "ambiguities": ambiguities}


def parse_rule_to_conditions(rule_text: str) -> dict[str, Any]:
    """Return parsed conditions, reusing prior results for identical policy text."""
    if not isinstance(rule_text, str) or not rule_text.strip():
        raise ValueError("rule_text must be a non-empty string.")

    return _parse_rule_cached(rule_text)


@lru_cache(maxsize=128)
def _parse_rule_cached(rule_text: str) -> dict[str, Any]:
    """Ask Gemini for strict, machine-readable rule conditions."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured in the environment or .env file.")

    client = genai.Client(api_key=api_key)
    prompt = f"""
Convert the policy below into a JSON object with exactly these top-level keys:
"conditions" and "ambiguities".
Each condition must contain:
- id: short unique string
- field: the data field being checked, such as income or attendance
- operator: one of <, <=, >, >=, ==, !=
- value: a number or boolean (never a formatted string)
- unit: string, empty if there is no unit
- enabled: true
Use one condition per independently testable requirement. Do not invent missing
thresholds. Put vague or underspecified phrases in ambiguities, including missing
dates/periods and unclear boundaries. Return JSON only, without markdown.

Policy:
{rule_text}
""".strip()
    response = client.models.generate_content(
        model="gemini-3.8-flash",
        contents=prompt,
        config=types.GenerateContentConfig(response_mime_type="application/json"),
    )
    response_text = response.text
    if not response_text:
        raise RuntimeError("Gemini returned an empty response.")

    try:
        parsed = json.loads(response_text)
    except json.JSONDecodeError as error:
        raise ValueError("Gemini returned invalid JSON.") from error
    return _validate_response(parsed)
