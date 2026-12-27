"""Deterministic synthetic-crowd generation and rule evaluation."""

import random
from typing import Any


_FIRST_NAMES = (
    "Aarav", "Aditi", "Ananya", "Arjun", "Dev", "Ishaan", "Kabir", "Kiara",
    "Maya", "Meera", "Neel", "Rohan", "Sara", "Vihaan", "Zoya",
)
_LAST_NAMES = (
    "Bose", "Chandra", "Desai", "Iyer", "Kapoor", "Mehta", "Nair",
    "Patel", "Rao", "Shah", "Singh", "Verma",
)
_OPERATOR_SYMBOLS = {
    "<": "<",
    "<=": "<=",
    "≤": "<=",
    ">": ">",
    ">=": ">=",
    "≥": ">=",
    "==": "==",
    "=": "==",
    "!=": "!=",
    "≠": "!=",
}


def _profile(
    index: int,
    rng: random.Random,
    rule_type: str,
    boundary_count: int,
    ambiguity_end: int,
) -> dict[str, Any]:
    normalized_type = rule_type.strip().lower().replace("-", "_").replace(" ", "_")
    is_hostel = normalized_type in {"hostel", "hostel_curfew", "curfew"}
    is_refund = normalized_type in {"refund", "refund_policy"}
    person: dict[str, Any] = {
        "id": index,
        "name": f"{rng.choice(_FIRST_NAMES)} {rng.choice(_LAST_NAMES)}",
        "income": rng.randint(80_000, 240_000),
        "attendance": round(rng.uniform(75.1, 100.0), 1),
        "hospital_days": 0,
        "curfew_hour": round(rng.uniform(19.0, 21.9), 1),
        "days_since_purchase": rng.randint(0, 13),
        "receipt_available": rng.choice([True, False]),
        "product_unused": True,
        "original_packaging": True,
        "late_entry_permission": True,
        "context_note": "",
        "ambiguity_case": False,
    }

    if index < boundary_count:
        if is_hostel:
            person["curfew_hour"] = round(22.1 + (index % 10) / 10, 1)
            person["late_entry_permission"] = index % 2 == 0
        elif is_refund:
            person["days_since_purchase"] = 15 + (index % 2)
            person["receipt_available"] = index % 2 == 0
        else:
            person["income"] = 250_000 + (index % 3) * 500
            person["attendance"] = 74.9 if index % 2 == 0 else 75.0
            person["hospital_days"] = 7 if index == 0 else 0
            if index == 0:
                person["context_note"] = "7 days hospitalized; no attendance exception is specified."
    elif index < ambiguity_end:
        person["ambiguity_case"] = True
        person["context_note"] = (
            "7 days hospitalized; the policy does not say whether this affects eligibility."
            if not is_hostel and not is_refund
            else "A relevant exception or boundary is not specified in the policy."
        )
        person["hospital_days"] = 7
        if not is_hostel and not is_refund:
            person["income"] = 250_000
            person["attendance"] = 74.9
    elif rng.random() < 0.05:
        if is_hostel:
            person["curfew_hour"] = round(rng.uniform(22.1, 24.0), 1)
            person["late_entry_permission"] = rng.choice([True, False])
        elif is_refund:
            failed_field = rng.choice(
                ["days_since_purchase", "product_unused", "original_packaging"]
            )
            person[failed_field] = (
                rng.randint(15, 45) if failed_field == "days_since_purchase" else False
            )
        elif rng.random() < 0.5:
            person["income"] = rng.randint(250_000, 500_000)
        else:
            person["attendance"] = round(rng.uniform(60.0, 75.0), 1)

    return person


def generate_crowd(rule_type: str, count: int = 1000) -> list[dict[str, Any]]:
    """Generate repeatable synthetic profiles, including boundary and ambiguity cases."""
    if not isinstance(rule_type, str) or not rule_type.strip():
        raise ValueError("rule_type must be a non-empty string.")
    if isinstance(count, bool) or not isinstance(count, int) or count < 0:
        raise ValueError("count must be a non-negative integer.")

    rng = random.Random(f"rulecrash:{rule_type.strip().lower()}:{count}")
    boundary_count = round(count * 0.35)
    ambiguity_end = boundary_count + round(count * 0.04)
    return [
        _profile(index, rng, rule_type, boundary_count, ambiguity_end)
        for index in range(count)
    ]


def _format_value(field: str, value: Any, unit: str) -> str:
    if field == "income" and isinstance(value, (int, float)) and not isinstance(value, bool):
        formatted = f"₹{value:,.0f}"
    else:
        formatted = str(value)
        if unit and isinstance(value, (int, float)) and not isinstance(value, bool):
            formatted = f"{formatted} {unit}"
    return formatted


def _compare(actual: Any, operator: str, expected: Any) -> bool:
    if operator == "<":
        return actual < expected
    if operator == "<=":
        return actual <= expected
    if operator == ">":
        return actual > expected
    if operator == ">=":
        return actual >= expected
    if operator == "==":
        return actual == expected
    if operator == "!=":
        return actual != expected
    raise ValueError(f"Unsupported operator: {operator!r}.")


def run_crash_test(
    people: list[dict[str, Any]],
    conditions: list[dict[str, Any]],
    ambiguities: list[str],
) -> dict[str, Any]:
    """Evaluate every profile against active conditions without model inference."""
    results = []
    ambiguity_notes = [note for note in ambiguities if isinstance(note, str) and note.strip()]

    for person in people:
        result = {**person, "status": "accepted", "reason": ""}
        if person.get("ambiguity_case"):
            result["status"] = "unclear"
            note = person.get("context_note") or "This synthetic case depends on an unspecified policy detail."
            result["reason"] = f"Unclear because {note}"
            results.append(result)
            continue

        rejection = None
        unclear = None
        for condition in conditions:
            enabled = condition.get("enabled", True)
            if not isinstance(enabled, bool):
                unclear = f"condition {condition.get('id', '<unknown>')} has an invalid enabled flag"
                break
            if not enabled:
                continue
            field = condition.get("field")
            operator_value = condition.get("operator")
            operator = (
                _OPERATOR_SYMBOLS.get(operator_value)
                if isinstance(operator_value, str)
                else None
            )
            expected = condition.get("value")
            if not isinstance(field, str) or field not in person or operator is None:
                unclear = f"condition {condition.get('id', '<unknown>')} cannot be tested with this profile"
                break
            if not isinstance(expected, (int, float, bool)):
                unclear = f"condition {condition.get('id', '<unknown>')} has a non-numeric or non-boolean value"
                break
            actual = person[field]
            if isinstance(actual, bool) != isinstance(expected, bool):
                unclear = f"condition {condition.get('id', '<unknown>')} uses an incompatible value type"
                break
            try:
                passed = _compare(actual, operator, expected)
            except TypeError:
                unclear = f"condition {condition.get('id', '<unknown>')} cannot be compared to this profile"
                break
            if not passed:
                unit = condition.get("unit", "")
                rejection = (
                    f"Rejected because {field} is {_format_value(field, actual, unit)} "
                    f"and rule requires {operator} {_format_value(field, expected, unit)}"
                )
                break

        if unclear:
            result["status"] = "unclear"
            result["reason"] = f"Unclear because {unclear}."
        elif rejection:
            result["status"] = "rejected"
            result["reason"] = rejection + "."
        else:
            result["reason"] = "Accepted because all enabled conditions are met."
            if ambiguity_notes:
                result["reason"] += f" Policy ambiguities noted: {ambiguity_notes[0]}"
        results.append(result)

    summary = {
        "total": len(results),
        "accepted": sum(person["status"] == "accepted" for person in results),
        "rejected": sum(person["status"] == "rejected" for person in results),
        "unclear": sum(person["status"] == "unclear" for person in results),
    }
    return {"results": results, "summary": summary}
