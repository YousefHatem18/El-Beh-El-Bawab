import os
import time
from typing import Any, Dict, List

import httpx


VALID_CATEGORIES = {
    "groceries",
    "pharmacy",
    "gas_cylinder",
    "plumbing",
    "electrical",
    "cleaning",
    "car_wash",
    "luggage_moving",
    "packages",
    "errands",
    "other",
}


def _safe_text(value: Any, fallback: str) -> str:
    text = str(value).strip() if value is not None else ""
    return text or fallback


def process_ai_assistant_turn(
    *,
    message: str,
    history: List[Dict[str, str]],
    current_draft: Dict[str, Any],
    requested_language: str = "auto",
) -> Dict[str, Any]:
    """Send a conversation turn to the n8n AI workflow and normalize its response."""
    started = time.time()
    webhook_url = os.getenv("N8N_ASSISTANT_WEBHOOK_URL", "").strip()

    if not webhook_url:
        return _unavailable_result(started)

    headers = {"Content-Type": "application/json"}
    api_key = os.getenv("N8N_ASSISTANT_API_KEY", "").strip()
    if api_key:
        headers["X-N8N-Assistant-Key"] = api_key

    payload = {
        "message": message,
        "history": history,
        "current_draft": current_draft,
        "requested_language": requested_language,
    }

    try:
        response = httpx.post(
            webhook_url,
            json=payload,
            headers=headers,
            auth=("N8N_ASSISTANT_API_KEY", api_key) if api_key else None,
            timeout=float(os.getenv("N8N_ASSISTANT_TIMEOUT", "30")),
        )
        response.raise_for_status()
        raw = response.json()
        if isinstance(raw, list):
            raw = raw[0] if raw else {}
        if "body" in raw and isinstance(raw["body"], dict):
            raw = raw["body"]
        return _normalize_result(raw, started)
    except (httpx.HTTPError, ValueError):
        return _unavailable_result(started)


def _normalize_result(raw: Dict[str, Any], started: float) -> Dict[str, Any]:
    category = raw.get("category_slug", "other")
    if category not in VALID_CATEGORIES:
        category = "other"

    urgency = raw.get("urgency", "normal")
    if urgency not in ("normal", "urgent", "scheduled"):
        urgency = "normal"

    payment = raw.get("payment_method", "cash")
    if payment not in ("cash", "instapay", "wallet"):
        payment = "cash"

    language = raw.get("language", "ar")
    if language not in ("ar", "en"):
        language = "ar"

    try:
        budget = float(raw.get("estimated_budget") or 0)
    except (TypeError, ValueError):
        budget = 0.0

    missing = raw.get("missing_fields")
    if not isinstance(missing, list):
        missing = []

    dynamic_fields = raw.get("dynamic_fields")
    if not isinstance(dynamic_fields, dict):
        dynamic_fields = {}

    return {
        "language": language,
        "category_slug": category,
        "title": _safe_text(raw.get("title"), "طلب خدمة جديد"),
        "description": _safe_text(raw.get("description"), ""),
        "urgency": urgency,
        "preferred_datetime": raw.get("preferred_datetime"),
        "estimated_budget": max(0.0, budget),
        "payment_method": payment,
        "instructions": str(raw.get("instructions") or ""),
        "dynamic_fields": dynamic_fields,
        "missing_fields": [str(item) for item in missing],
        "ready_for_confirmation": bool(raw.get("ready_for_confirmation", False)),
        "reply": _safe_text(raw.get("reply"), "تم استلام رسالتك."),
        "provider": str(raw.get("provider") or "n8n"),
        "latency_ms": int((time.time() - started) * 1000),
    }


def _unavailable_result(started: float) -> Dict[str, Any]:
    return {
        "language": "ar",
        "category_slug": "other",
        "title": "طلب خدمة جديد",
        "description": "",
        "urgency": "normal",
        "preferred_datetime": None,
        "estimated_budget": 0.0,
        "payment_method": "cash",
        "instructions": "",
        "dynamic_fields": {},
        "missing_fields": ["المساعد الذكي غير متصل حالياً"],
        "ready_for_confirmation": False,
        "reply": "المساعد الذكي غير متصل حالياً. تأكد من تشغيل n8n وإضافة رابط Webhook إلى إعدادات المشروع.",
        "provider": "n8n-unavailable",
        "latency_ms": int((time.time() - started) * 1000),
    }
