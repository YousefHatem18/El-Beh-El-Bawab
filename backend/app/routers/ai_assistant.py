import json
import os
import re
import secrets
from typing import Any, Dict, Optional

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from app.ai.assistant import process_ai_assistant_turn
from app.core.database import get_db
from app.core.deps import get_current_user, resolve_building_id
from app.schemas.models import AIAssistantMessageRequest, AIAssistantPublishRequest
from app.services.realtime import emit_ws_building, notify_building_providers

router = APIRouter(prefix="/api/ai/assistant", tags=["AI Request Assistant"])


# ---------------------------------------------------------------------------
# تأكيد الطلب بالكلام: كلمة "أكد" في الشات تكفي لنشر الطلب الجاهز
# ---------------------------------------------------------------------------
_CONFIRM_WORDS = {
    "اكد", "اكده", "اكدلي", "اكدو", "تاكيد", "تاكيده", "اعتمد", "اعتمده",
    "انشر", "انشره", "ابعت", "ابعته", "confirm", "confirmed", "publish", "submit",
}
_AR_DIACRITICS = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u0640]")


def _normalize_ar(text: str) -> str:
    text = _AR_DIACRITICS.sub("", text or "").lower()
    text = re.sub("[إأآا]", "ا", text)
    text = text.replace("ى", "ي").replace("ة", "ه")
    return re.sub(r"[^\w\s]", " ", text)


def is_confirm_message(message: str) -> bool:
    """رسالة قصيرة (حتى 5 كلمات) فيها كلمة تأكيد صريحة."""
    words = _normalize_ar(message).split()
    if not words or len(words) > 5:
        return False
    return any(w in _CONFIRM_WORDS for w in words)


def _draft_is_ready(session_row, draft: Dict[str, Any]) -> bool:
    if not session_row or session_row["status"] == "published":
        return False
    try:
        missing = json.loads(session_row["missing_fields_json"] or "[]")
    except ValueError:
        missing = []
    return (
        not missing
        and bool(str(draft.get("description") or "").strip())
        and bool(str(draft.get("title") or "").strip())
        and bool(draft.get("category_slug"))
    )


def _insert_published_request(
    conn,
    user: Dict[str, Any],
    session_id: str,
    building_id: int,
    *,
    category_slug: str,
    title: str,
    description: str,
    dynamic_fields: Dict[str, Any],
    urgency: str,
    preferred_datetime: Optional[str],
    estimated_budget: float,
    instructions: str,
    payment_method: str,
) -> Dict[str, Any]:
    cat = conn.execute(
        "SELECT * FROM service_categories WHERE slug = ?;", (category_slug,)
    ).fetchone()
    if not cat:
        raise HTTPException(status_code=400, detail="فئة الخدمة غير صالحة")

    membership = conn.execute(
        "SELECT apartment_number, floor_number FROM building_memberships WHERE building_id = ? AND user_id = ?;",
        (building_id, user["id"]),
    ).fetchone()
    apt = (
        (membership["apartment_number"] if membership and membership["apartment_number"] else None)
        or user["profile"].get("apartment_number")
        or "غير محدد"
    )
    floor = (
        membership["floor_number"]
        if membership and membership["floor_number"] is not None
        else user["profile"].get("floor_number")
    )

    cur = conn.execute(
        """
        INSERT INTO service_requests (
            building_id, resident_id, category_slug, title, description, dynamic_fields_json,
            apartment_number, floor_number, urgency, preferred_datetime,
            estimated_budget, instructions, payment_method, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published');
        """,
        (
            building_id,
            user["id"],
            category_slug,
            title.strip(),
            description.strip(),
            json.dumps(dynamic_fields or {}, ensure_ascii=False),
            apt,
            floor,
            urgency,
            preferred_datetime,
            estimated_budget,
            (instructions or "").strip(),
            payment_method,
        ),
    )
    req_id = cur.lastrowid
    conn.execute(
        """
        INSERT INTO request_status_history (request_id, old_status, new_status, changed_by_user_id, note)
        VALUES (?, NULL, 'published', ?, 'تم إنشاء الطلب ونشره عبر المساعد الذكي بعد تأكيد الساكن');
        """,
        (req_id, user["id"]),
    )
    conn.execute(
        "UPDATE ai_conversations SET status = 'published', updated_at = CURRENT_TIMESTAMP WHERE session_id = ?;",
        (session_id,),
    )
    notify_building_providers(
        conn,
        building_id=building_id,
        title=f"طلب جديد عبر المساعد الذكي ({cat['name_ar']})",
        body=f"{title.strip()} — {apt}",
        notif_type="new_request",
        reference_type="service_request",
        reference_id=req_id,
    )
    emit_ws_building(
        building_id,
        {"event": "new_request", "request_id": req_id, "building_id": building_id, "urgency": urgency},
    )
    return dict(conn.execute("SELECT * FROM service_requests WHERE id = ?;", (req_id,)).fetchone())



@router.post("/message")
def send_ai_assistant_message(
    payload: AIAssistantMessageRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """محادثة تفاعلية مع المساعد الذكي لاستخراج الطلب وطرح الأسئلة الناقصة دون اختلاق بيانات."""
    with get_db() as conn:
        b_id = resolve_building_id(conn, user, payload.building_id)
        session_id = payload.session_id or f"ai_{user['id']}_{secrets.token_hex(6)}"

        session_row = conn.execute(
            "SELECT * FROM ai_conversations WHERE session_id = ?;", (session_id,)
        ).fetchone()
        if session_row:
            if session_row["user_id"] != user["id"]:
                raise HTTPException(status_code=403, detail="جلسة المحادثة تخص مستخدماً آخر")
            messages = json.loads(session_row["messages_json"] or "[]")
            current_draft = json.loads(session_row["current_draft_json"] or "{}")
        else:
            messages = []
            current_draft = {}
            conn.execute(
                """
                INSERT INTO ai_conversations (session_id, building_id, user_id, language)
                VALUES (?, ?, ?, ?);
                """,
                (session_id, b_id, user["id"], payload.language or "auto"),
            )

        text_in = payload.message.strip()
        if session_row and current_draft and is_confirm_message(text_in) and _draft_is_ready(session_row, current_draft):
            if user["role"] not in ("resident", "building_admin", "super_admin"):
                raise HTTPException(status_code=403, detail="فقط السكان يمكنهم نشر طلبات")
            created = _insert_published_request(
                conn,
                user,
                session_id,
                b_id,
                category_slug=current_draft["category_slug"],
                title=current_draft["title"],
                description=current_draft["description"],
                dynamic_fields=current_draft.get("dynamic_fields") or {},
                urgency=current_draft.get("urgency") or "normal",
                preferred_datetime=current_draft.get("preferred_datetime"),
                estimated_budget=float(current_draft.get("estimated_budget") or 0),
                instructions=current_draft.get("instructions") or "",
                payment_method=current_draft.get("payment_method") or "cash",
            )
            reply = f"تمام، الطلب اتأكد واتنشر (#{created['id']}). هتوصلك العروض قريب."
            messages.append({"role": "user", "content": text_in})
            messages.append({"role": "assistant", "content": reply})
            conn.execute(
                "UPDATE ai_conversations SET messages_json = ?, updated_at = CURRENT_TIMESTAMP WHERE session_id = ?;",
                (json.dumps(messages, ensure_ascii=False), session_id),
            )
            return {
                "session_id": session_id,
                "building_id": b_id,
                "reply": reply,
                "language": "ar",
                "ready_for_confirmation": False,
                "needs_clarification": False,
                "missing_fields": [],
                "extracted_request": current_draft,
                "provider": "auto-confirm",
                "latency_ms": 0,
                "messages": messages,
                "published": True,
                "request": created,
            }

        ai_out = process_ai_assistant_turn(
            message=payload.message.strip(),
            history=messages,
            current_draft=current_draft,
            requested_language=payload.language or "auto",
        )

        messages.append({"role": "user", "content": payload.message.strip()})
        messages.append({"role": "assistant", "content": ai_out["reply"]})

        updated_draft = {
            "category_slug": ai_out["category_slug"],
            "title": ai_out["title"],
            "description": ai_out["description"],
            "urgency": ai_out["urgency"],
            "preferred_datetime": ai_out["preferred_datetime"],
            "estimated_budget": ai_out["estimated_budget"],
            "payment_method": ai_out["payment_method"],
            "instructions": ai_out["instructions"],
            "dynamic_fields": ai_out["dynamic_fields"],
        }

        conn.execute(
            """
            UPDATE ai_conversations
            SET language = ?, messages_json = ?, current_draft_json = ?, missing_fields_json = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE session_id = ?;
            """,
            (
                ai_out["language"],
                json.dumps(messages, ensure_ascii=False),
                json.dumps(updated_draft, ensure_ascii=False),
                json.dumps(ai_out["missing_fields"], ensure_ascii=False),
                session_id,
            ),
        )

        return {
            "session_id": session_id,
            "building_id": b_id,
            "reply": ai_out["reply"],
            "language": ai_out["language"],
            "ready_for_confirmation": ai_out["ready_for_confirmation"],
            "needs_clarification": not ai_out["ready_for_confirmation"],
            "missing_fields": ai_out["missing_fields"],
            "extracted_request": updated_draft,
            "provider": ai_out.get("provider"),
            "latency_ms": ai_out.get("latency_ms"),
            "messages": messages,
        }


@router.post("/publish", status_code=status.HTTP_201_CREATED)
def confirm_and_publish_ai_request(
    payload: AIAssistantPublishRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """نشر الطلب المستخرج من الذكاء الاصطناعي فقط بعد تأكيد الساكن الصريح."""
    if not payload.confirmed:
        raise HTTPException(
            status_code=400,
            detail="لا يمكن نشر الطلب بدون تأكيد صريح من الساكن (confirmed=true)",
        )
    if user["role"] not in ("resident", "building_admin", "super_admin"):
        raise HTTPException(status_code=403, detail="فقط السكان يمكنهم نشر طلبات")

    with get_db() as conn:
        session_row = conn.execute(
            "SELECT * FROM ai_conversations WHERE session_id = ?;", (payload.session_id,)
        ).fetchone()
        if not session_row or session_row["user_id"] != user["id"]:
            raise HTTPException(status_code=404, detail="جلسة المساعد الذكي غير موجودة")

        b_id = resolve_building_id(conn, user, payload.building_id or session_row["building_id"])
        return _insert_published_request(
            conn,
            user,
            payload.session_id,
            b_id,
            category_slug=payload.category_slug,
            title=payload.title,
            description=payload.description,
            dynamic_fields=payload.dynamic_fields,
            urgency=payload.urgency,
            preferred_datetime=payload.preferred_datetime,
            estimated_budget=payload.estimated_budget,
            instructions=payload.instructions,
            payment_method=payload.payment_method,
        )


@router.post("/transcribe")
async def transcribe_audio(
    audio: UploadFile = File(...),
    language: str = "ar",
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تحويل الصوت إلى نص (STT) عبر Whisper على Groq."""
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(status_code=503, detail="مفتاح GROQ_API_KEY غير مضبوط في ملف .env")
    data = await audio.read()
    if not data:
        raise HTTPException(status_code=400, detail="ملف الصوت فارغ")
    if len(data) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="ملف الصوت كبير جداً")

    model = os.getenv("GROQ_STT_MODEL", "whisper-large-v3")
    form = {"model": model, "response_format": "json", "temperature": "0"}
    if language in ("ar", "en"):
        form["language"] = language
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {api_key}"},
                data=form,
                files={"file": (audio.filename or "voice.webm", data, audio.content_type or "audio/webm")},
            )
        resp.raise_for_status()
        text = (resp.json().get("text") or "").strip()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"فشل تحويل الصوت ({exc.response.status_code})")
    except (httpx.HTTPError, ValueError):
        raise HTTPException(status_code=502, detail="تعذر الاتصال بخدمة تحويل الصوت")
    if not text:
        raise HTTPException(status_code=422, detail="لم يتم التقاط كلام واضح، حاول مرة أخرى")
    return {"text": text, "model": model}
