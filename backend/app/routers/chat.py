import json
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.core.database import get_db
from app.core.deps import assert_user_in_building, get_current_user
from app.schemas.models import ChatMessageCreate
from app.services.realtime import create_notification, emit_ws_user

router = APIRouter(prefix="/api/chat", tags=["In-App Chat & Negotiation"])


@router.get("/conversations")
def list_my_conversations(
    building_id: Optional[int] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """عرض المحادثات الخاصة المصرح بها للمستخدم مع عداد الرسائل غير المقروءة."""
    with get_db() as conn:
        sql = """
            SELECT c.*,
                   sr.title AS request_title, sr.status AS request_status, sr.category_slug,
                   res.full_name AS resident_name, res.avatar_url AS resident_avatar,
                   prov.full_name AS provider_name, prov.avatar_url AS provider_avatar,
                   (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
                   (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
            FROM conversations c
            JOIN service_requests sr ON sr.id = c.request_id
            JOIN users res ON res.id = c.resident_id
            JOIN users prov ON prov.id = c.provider_id
            WHERE (c.resident_id = ? OR c.provider_id = ?)
        """
        params = [user["id"], user["id"], user["id"]]
        if building_id is not None:
            assert_user_in_building(conn, user, building_id)
            sql += " AND c.building_id = ?"
            params.append(building_id)
        sql += " ORDER BY c.last_message_at DESC, c.id DESC;"
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.get("/conversations/{conversation_id}/messages")
def get_conversation_messages(
    conversation_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """جلب رسائل محادثة وتحديث حالة القراءة."""
    with get_db() as conn:
        conv = conn.execute(
            "SELECT * FROM conversations WHERE id = ?;", (conversation_id,)
        ).fetchone()
        if not conv:
            raise HTTPException(status_code=404, detail="المحادثة غير موجودة")
        if user["role"] != "super_admin" and user["id"] not in (
            conv["resident_id"],
            conv["provider_id"],
        ):
            raise HTTPException(status_code=403, detail="غير مصرح لك بالوصول لهذه المحادثة")

        conn.execute(
            "UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?;",
            (conversation_id, user["id"]),
        )
        rows = conn.execute(
            """
            SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.avatar_url AS sender_avatar
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            WHERE m.conversation_id = ?
            ORDER BY m.created_at ASC, m.id ASC;
            """,
            (conversation_id,),
        ).fetchall()
        results = []
        for r in rows:
            d = dict(r)
            try:
                d["metadata"] = json.loads(d.pop("metadata_json") or "{}")
            except Exception:
                d["metadata"] = {}
            results.append(d)
        return results


@router.post("/messages", status_code=status.HTTP_201_CREATED)
def send_message(
    payload: ChatMessageCreate, user: Dict[str, Any] = Depends(get_current_user)
):
    """إرسال رسالة نصية أو صورة أو تحديث تفاوض داخل محادثة مصرح بها."""
    with get_db() as conn:
        conv = None
        if payload.conversation_id:
            conv = conn.execute(
                "SELECT * FROM conversations WHERE id = ?;", (payload.conversation_id,)
            ).fetchone()
            if not conv:
                raise HTTPException(status_code=404, detail="المحادثة غير موجودة")
        elif payload.request_id:
            req = conn.execute(
                "SELECT * FROM service_requests WHERE id = ?;", (payload.request_id,)
            ).fetchone()
            if not req:
                raise HTTPException(status_code=404, detail="الطلب غير موجود")
            assert_user_in_building(conn, user, req["building_id"])
            if user["id"] == req["resident_id"]:
                provider_id = payload.recipient_id or req["assigned_provider_id"]
                if not provider_id:
                    raise HTTPException(status_code=400, detail="حدد مقدم الخدمة لبدء المحادثة")
                resident_id = user["id"]
            else:
                resident_id = req["resident_id"]
                provider_id = user["id"]
            conv = conn.execute(
                "SELECT * FROM conversations WHERE request_id = ? AND resident_id = ? AND provider_id = ?;",
                (payload.request_id, resident_id, provider_id),
            ).fetchone()
            if not conv:
                cur_c = conn.execute(
                    "INSERT INTO conversations (building_id, request_id, resident_id, provider_id) VALUES (?, ?, ?, ?);",
                    (req["building_id"], payload.request_id, resident_id, provider_id),
                )
                conv = conn.execute("SELECT * FROM conversations WHERE id = ?;", (cur_c.lastrowid,)).fetchone()
        else:
            raise HTTPException(status_code=400, detail="يجب تحديد conversation_id أو request_id")

        if user["role"] != "super_admin" and user["id"] not in (
            conv["resident_id"],
            conv["provider_id"],
        ):
            raise HTTPException(status_code=403, detail="غير مصرح لك بالإرسال في هذه المحادثة")

        cur = conn.execute(
            """
            INSERT INTO messages (conversation_id, building_id, sender_id, message_type, content, attachment_url, metadata_json)
            VALUES (?, ?, ?, ?, ?, ?, ?);
            """,
            (
                conv["id"],
                conv["building_id"],
                user["id"],
                payload.message_type,
                payload.content.strip(),
                payload.attachment_url,
                json.dumps(payload.metadata or {}, ensure_ascii=False),
            ),
        )
        msg_id = cur.lastrowid
        conn.execute("UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?;", (conv["id"],))

        recipient_id = (
            conv["provider_id"] if user["id"] == conv["resident_id"] else conv["resident_id"]
        )
        msg_row = conn.execute(
            """
            SELECT m.*, u.full_name AS sender_name, u.role AS sender_role
            FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?;
            """,
            (msg_id,),
        ).fetchone()
        msg_dict = dict(msg_row)

        create_notification(
            conn,
            building_id=conv["building_id"],
            user_id=recipient_id,
            title=f"رسالة جديدة من {user['full_name']} 💬",
            body=payload.content.strip()[:120],
            notif_type="new_message",
            reference_type="conversation",
            reference_id=conv["id"],
        )
        emit_ws_user(
            recipient_id,
            {"event": "chat_message", "conversation_id": conv["id"], "message": msg_dict},
        )
        return msg_dict
