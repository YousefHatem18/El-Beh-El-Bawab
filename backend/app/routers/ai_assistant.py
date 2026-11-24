import json
import secrets
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, status
from app.ai.assistant import process_ai_assistant_turn
from app.core.database import get_db
from app.core.deps import get_current_user, resolve_building_id
from app.schemas.models import AIAssistantMessageRequest, AIAssistantPublishRequest
from app.services.realtime import emit_ws_building, notify_building_providers

router = APIRouter(prefix="/api/ai/assistant", tags=["AI Request Assistant"])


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
        cat = conn.execute(
            "SELECT * FROM service_categories WHERE slug = ?;", (payload.category_slug,)
        ).fetchone()
        if not cat:
            raise HTTPException(status_code=400, detail="فئة الخدمة غير صالحة")

        membership = conn.execute(
            "SELECT apartment_number, floor_number FROM building_memberships WHERE building_id = ? AND user_id = ?;",
            (b_id, user["id"]),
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
                b_id,
                user["id"],
                payload.category_slug,
                payload.title.strip(),
                payload.description.strip(),
                json.dumps(payload.dynamic_fields or {}, ensure_ascii=False),
                apt,
                floor,
                payload.urgency,
                payload.preferred_datetime,
                payload.estimated_budget,
                payload.instructions.strip(),
                payload.payment_method,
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
            (payload.session_id,),
        )

        notify_building_providers(
            conn,
            building_id=b_id,
            title=f"طلب جديد عبر المساعد الذكي ({cat['name_ar']})",
            body=f"{payload.title.strip()} — {apt}",
            notif_type="new_request",
            reference_type="service_request",
            reference_id=req_id,
        )
        emit_ws_building(
            b_id,
            {"event": "new_request", "request_id": req_id, "building_id": b_id, "urgency": payload.urgency},
        )
        req_row = conn.execute("SELECT * FROM service_requests WHERE id = ?;", (req_id,)).fetchone()
        return dict(req_row)
