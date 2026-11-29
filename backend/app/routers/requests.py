import json
import secrets
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from app.core.config import UPLOAD_DIR
from app.core.database import get_db
from app.core.deps import (
    assert_user_in_building,
    get_current_user,
    resolve_building_id,
    write_audit_log,
)
from app.schemas.models import (
    OfferAction,
    OfferCreate,
    RequestStatusTransition,
    ServiceRequestCreate,
    ServiceRequestUpdate,
)
from app.services.realtime import (
    create_notification,
    emit_ws_building,
    emit_ws_user,
    notify_building_providers,
)

router = APIRouter(prefix="/api/requests", tags=["Service Requests, Offers & Lifecycle"])

VALID_TRANSITIONS = {
    "draft": {"published", "cancelled"},
    "published": {"offers_received", "cancelled"},
    "offers_received": {"offer_accepted", "cancelled"},
    "offer_accepted": {"provider_assigned", "cancelled", "disputed"},
    "provider_assigned": {"provider_on_the_way", "in_progress", "cancelled", "disputed"},
    "provider_on_the_way": {"in_progress", "completed_by_provider", "cancelled", "disputed"},
    "in_progress": {"completed_by_provider", "disputed"},
    "completed_by_provider": {"confirmed_by_resident", "disputed"},
    "confirmed_by_resident": {"disputed"},
    "cancelled": set(),
    "disputed": {"confirmed_by_resident", "cancelled"},
}


def _record_status(
    conn, request_id: int, old_status: Optional[str], new_status: str, actor_id: int, note: str = ""
) -> None:
    conn.execute(
        """
        INSERT INTO request_status_history (request_id, old_status, new_status, changed_by_user_id, note)
        VALUES (?, ?, ?, ?, ?);
        """,
        (request_id, old_status, new_status, actor_id, note),
    )


def _format_request_row(row, viewer: Dict[str, Any]) -> Dict[str, Any]:
    item = dict(row)
    try:
        item["dynamic_fields"] = json.loads(item.pop("dynamic_fields_json") or "{}")
    except Exception:
        item["dynamic_fields"] = {}
    # Privacy protection: hide resident phone unless viewer is super_admin or the resident themselves
    if viewer["role"] not in ("super_admin",) and item["resident_id"] != viewer["id"]:
        item.pop("resident_phone", None)
    return item


@router.get("/categories")
def list_service_categories():
    """جلب فئات الخدمات الـ ١١ مع حقول النماذج الديناميكية."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM service_categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC;"
        ).fetchall()
        results = []
        for r in rows:
            d = dict(r)
            try:
                d["dynamic_schema"] = json.loads(d.pop("dynamic_schema_json") or "[]")
            except Exception:
                d["dynamic_schema"] = []
            results.append(d)
        return results


@router.get("")
def list_service_requests(
    building_id: Optional[int] = Query(default=None),
    category_slug: Optional[str] = Query(default=None),
    urgency: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    mine_only: bool = Query(default=False),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """جلب الطلبات مع عزل تام بين العمارات وترتيب الطلبات المستعجلة أولاً."""
    with get_db() as conn:
        approved_ids: List[int] = user.get("approved_building_ids", [])

        base_sql = """
            SELECT sr.*,
                   b.name AS building_name, b.invite_code AS building_code,
                   sc.name_ar AS category_name_ar, sc.name_en AS category_name_en, sc.icon AS category_icon,
                   r.full_name AS resident_name, r.phone AS resident_phone,
                   p.full_name AS assigned_provider_name,
                   (SELECT COUNT(*) FROM provider_offers po WHERE po.request_id = sr.id) AS offers_count,
                   (SELECT COUNT(*) FROM provider_offers po WHERE po.request_id = sr.id AND po.status = 'pending') AS pending_offers_count
            FROM service_requests sr
            JOIN buildings b ON b.id = sr.building_id
            LEFT JOIN service_categories sc ON sc.slug = sr.category_slug
            JOIN users r ON r.id = sr.resident_id
            LEFT JOIN users p ON p.id = sr.assigned_provider_id
            WHERE 1=1
        """
        params: List[Any] = []

        if user["role"] == "super_admin":
            if building_id is not None:
                base_sql += " AND sr.building_id = ?"
                params.append(building_id)
        else:
            if not approved_ids:
                return []
            if building_id is not None:
                if building_id not in approved_ids:
                    raise HTTPException(
                        status_code=403, detail="غير مصرح لك بعرض طلبات هذه العمارة"
                    )
                base_sql += " AND sr.building_id = ?"
                params.append(building_id)
            else:
                placeholders = ",".join("?" for _ in approved_ids)
                base_sql += f" AND sr.building_id IN ({placeholders})"
                params.extend(approved_ids)

            if user["role"] == "resident":
                # Residents only see their own requests inside their building
                base_sql += " AND sr.resident_id = ?"
                params.append(user["id"])
            elif user["role"] == "provider":
                # Providers see published/offers_received requests in their authorized buildings OR jobs assigned to them
                base_sql += " AND sr.status != 'draft'"
                if mine_only:
                    base_sql += " AND sr.assigned_provider_id = ?"
                    params.append(user["id"])

        if category_slug:
            base_sql += " AND sr.category_slug = ?"
            params.append(category_slug)
        if urgency:
            base_sql += " AND sr.urgency = ?"
            params.append(urgency)
        if status_filter:
            base_sql += " AND sr.status = ?"
            params.append(status_filter)
        if date_from:
            base_sql += " AND date(sr.created_at) >= date(?)"
            params.append(date_from)
        if date_to:
            base_sql += " AND date(sr.created_at) <= date(?)"
            params.append(date_to)

        base_sql += """
            ORDER BY
                CASE sr.urgency WHEN 'urgent' THEN 1 WHEN 'scheduled' THEN 2 ELSE 3 END,
                sr.created_at DESC;
        """
        rows = conn.execute(base_sql, params).fetchall()
        return [_format_request_row(r, user) for r in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_service_request(
    payload: ServiceRequestCreate, user: Dict[str, Any] = Depends(get_current_user)
):
    """إنشاء طلب خدمة جديد (مسودة أو منشور) من الساكن."""
    if user["role"] not in ("resident", "building_admin", "super_admin"):
        raise HTTPException(status_code=403, detail="فقط السكان يمكنهم إنشاء طلبات خدمة")

    with get_db() as conn:
        b_id = resolve_building_id(conn, user, payload.building_id)
        cat = conn.execute(
            "SELECT * FROM service_categories WHERE slug = ? AND is_active = 1;",
            (payload.category_slug,),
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
        initial_status = "published" if payload.publish_immediately else "draft"

        cur = conn.execute(
            """
            INSERT INTO service_requests (
                building_id, resident_id, category_slug, title, description, dynamic_fields_json,
                apartment_number, floor_number, location_notes, urgency, preferred_datetime,
                estimated_budget, instructions, payment_method, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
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
                payload.location_notes.strip(),
                payload.urgency,
                payload.preferred_datetime,
                payload.estimated_budget,
                payload.instructions.strip(),
                payload.payment_method,
                initial_status,
            ),
        )
        req_id = cur.lastrowid
        _record_status(
            conn,
            req_id,
            None,
            initial_status,
            user["id"],
            "تم إنشاء الطلب ونشره لمقدمي الخدمة" if initial_status == "published" else "حفظ كمسودة",
        )

        if initial_status == "published":
            urgency_tag = "🔥 مستعجل: " if payload.urgency == "urgent" else ""
            notify_building_providers(
                conn,
                building_id=b_id,
                title=f"{urgency_tag}طلب خدمة جديد ({cat['name_ar']})",
                body=f"{payload.title.strip()} — {apt}",
                notif_type="new_request",
                reference_type="service_request",
                reference_id=req_id,
            )
            emit_ws_building(
                b_id,
                {
                    "event": "new_request",
                    "request_id": req_id,
                    "building_id": b_id,
                    "urgency": payload.urgency,
                    "title": payload.title.strip(),
                },
            )

        row = conn.execute(
            """
            SELECT sr.*, b.name AS building_name, b.invite_code AS building_code,
                   sc.name_ar AS category_name_ar, sc.name_en AS category_name_en, sc.icon AS category_icon,
                   r.full_name AS resident_name, r.phone AS resident_phone,
                   NULL AS assigned_provider_name,
                   0 AS offers_count, 0 AS pending_offers_count
            FROM service_requests sr
            JOIN buildings b ON b.id = sr.building_id
            LEFT JOIN service_categories sc ON sc.slug = sr.category_slug
            JOIN users r ON r.id = sr.resident_id
            WHERE sr.id = ?;
            """,
            (req_id,),
        ).fetchone()
        return _format_request_row(row, user)


@router.get("/{request_id}")
def get_service_request_detail(
    request_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """عرض تفاصيل الطلب كاملة مع العروض وتاريخ الحالات والمرفقات."""
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT sr.*, b.name AS building_name, b.invite_code AS building_code,
                   sc.name_ar AS category_name_ar, sc.name_en AS category_name_en, sc.icon AS category_icon,
                   r.full_name AS resident_name, r.phone AS resident_phone,
                   p.full_name AS assigned_provider_name,
                   (SELECT COUNT(*) FROM provider_offers po WHERE po.request_id = sr.id) AS offers_count,
                   (SELECT COUNT(*) FROM provider_offers po WHERE po.request_id = sr.id AND po.status = 'pending') AS pending_offers_count
            FROM service_requests sr
            JOIN buildings b ON b.id = sr.building_id
            LEFT JOIN service_categories sc ON sc.slug = sr.category_slug
            JOIN users r ON r.id = sr.resident_id
            LEFT JOIN users p ON p.id = sr.assigned_provider_id
            WHERE sr.id = ?;
            """,
            (request_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="الطلب غير موجود")

        membership = assert_user_in_building(conn, user, row["building_id"])
        is_b_admin = membership and membership["role_in_building"] == "building_admin"
        if (
            user["role"] == "resident"
            and row["resident_id"] != user["id"]
            and not is_b_admin
        ):
            raise HTTPException(status_code=403, detail="غير مصرح لك بعرض طلب ساكن آخر")
        if row["status"] == "draft" and row["resident_id"] != user["id"] and user["role"] != "super_admin":
            raise HTTPException(status_code=403, detail="هذا الطلب مسودة خاصة بالساكن")

        data = _format_request_row(row, user)

        # Offers: resident/admins see all offers; provider sees only their own offers
        offers_sql = """
            SELECT po.*, u.full_name AS provider_name, u.avatar_url AS provider_avatar, u.is_verified AS provider_verified,
                   up.rating_avg AS provider_rating, up.completed_jobs_count AS provider_jobs, up.availability_status AS provider_availability
            FROM provider_offers po
            JOIN users u ON u.id = po.provider_id
            LEFT JOIN user_profiles up ON up.user_id = po.provider_id
            WHERE po.request_id = ?
        """
        offer_params: List[Any] = [request_id]
        if user["role"] == "provider":
            offers_sql += " AND po.provider_id = ?"
            offer_params.append(user["id"])
        offers_sql += " ORDER BY po.created_at DESC;"

        offers = []
        for off in conn.execute(offers_sql, offer_params).fetchall():
            o = dict(off)
            try:
                o["cost_breakdown"] = json.loads(o.pop("cost_breakdown_json") or "[]")
            except Exception:
                o["cost_breakdown"] = []
            offers.append(o)
        data["offers"] = offers

        data["status_history"] = [
            dict(h)
            for h in conn.execute(
                """
                SELECT h.*, u.full_name AS changed_by_name
                FROM request_status_history h
                LEFT JOIN users u ON u.id = h.changed_by_user_id
                WHERE h.request_id = ?
                ORDER BY h.created_at ASC, h.id ASC;
                """,
                (request_id,),
            ).fetchall()
        ]
        data["attachments"] = [
            dict(a)
            for a in conn.execute(
                "SELECT * FROM request_attachments WHERE request_id = ? ORDER BY created_at DESC;",
                (request_id,),
            ).fetchall()
        ]
        payment_row = conn.execute(
            "SELECT * FROM payments WHERE request_id = ?;", (request_id,)
        ).fetchone()
        data["payment"] = dict(payment_row) if payment_row else None
        review_row = conn.execute(
            "SELECT * FROM reviews WHERE request_id = ?;", (request_id,)
        ).fetchone()
        data["review"] = dict(review_row) if review_row else None
        return data


@router.put("/{request_id}")
def update_service_request(
    request_id: int,
    payload: ServiceRequestUpdate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تعديل الطلب قبل تعيين مقدم الخدمة."""
    with get_db() as conn:
        req = conn.execute("SELECT * FROM service_requests WHERE id = ?;", (request_id,)).fetchone()
        if not req:
            raise HTTPException(status_code=404, detail="الطلب غير موجود")
        if req["resident_id"] != user["id"] and user["role"] != "super_admin":
            raise HTTPException(status_code=403, detail="فقط صاحب الطلب يمكنه تعديله")
        if req["status"] not in ("draft", "published", "offers_received"):
            raise HTTPException(status_code=400, detail="لا يمكن تعديل الطلب بعد قبول العرض")

        dyn_json = (
            json.dumps(payload.dynamic_fields, ensure_ascii=False)
            if payload.dynamic_fields is not None
            else req["dynamic_fields_json"]
        )
        new_status = payload.status or req["status"]
        conn.execute(
            """
            UPDATE service_requests
            SET title = COALESCE(?, title),
                description = COALESCE(?, description),
                dynamic_fields_json = ?,
                urgency = COALESCE(?, urgency),
                preferred_datetime = COALESCE(?, preferred_datetime),
                estimated_budget = COALESCE(?, estimated_budget),
                instructions = COALESCE(?, instructions),
                payment_method = COALESCE(?, payment_method),
                status = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (
                payload.title,
                payload.description,
                dyn_json,
                payload.urgency,
                payload.preferred_datetime,
                payload.estimated_budget,
                payload.instructions,
                payload.payment_method,
                new_status,
                request_id,
            ),
        )
        if new_status != req["status"]:
            _record_status(conn, request_id, req["status"], new_status, user["id"], "تم نشر المسودة")
        return get_service_request_detail(request_id, user)


@router.post("/{request_id}/attachments", status_code=status.HTTP_201_CREATED)
async def upload_request_attachment(
    request_id: int,
    attachment_type: str = Form(default="request_photo"),
    file: UploadFile = File(...),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """رفع صورة أو إيصال مرفق بالطلب."""
    if attachment_type not in ("request_photo", "receipt", "chat_image"):
        raise HTTPException(status_code=400, detail="نوع المرفق غير صحيح")
    ext = Path(file.filename or "image.png").suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp", ".pdf"}:
        raise HTTPException(status_code=400, detail="صيغة الملف غير مدعومة")
    content = await file.read()
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="حجم الملف يتجاوز 8 ميجابايت")

    with get_db() as conn:
        req = conn.execute("SELECT * FROM service_requests WHERE id = ?;", (request_id,)).fetchone()
        if not req:
            raise HTTPException(status_code=404, detail="الطلب غير موجود")
        assert_user_in_building(conn, user, req["building_id"])

        fname = f"req_{request_id}_{secrets.token_hex(6)}{ext}"
        (UPLOAD_DIR / fname).write_bytes(content)
        file_url = f"/uploads/{fname}"
        cur = conn.execute(
            """
            INSERT INTO request_attachments (request_id, uploaded_by, file_url, file_name, attachment_type)
            VALUES (?, ?, ?, ?, ?);
            """,
            (request_id, user["id"], file_url, file.filename or fname, attachment_type),
        )
        return dict(
            conn.execute("SELECT * FROM request_attachments WHERE id = ?;", (cur.lastrowid,)).fetchone()
        )


@router.post("/{request_id}/offers", status_code=status.HTTP_201_CREATED)
def submit_offer(
    request_id: int,
    payload: OfferCreate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تقديم عرض سعر من مقدم خدمة على طلب متاح (لا يتم التعيين إلا بعد موافقة الساكن)."""
    if user["role"] != "provider":
        raise HTTPException(status_code=403, detail="فقط البواب أو مقدم الخدمة يمكنه تقديم عروض")

    with get_db() as conn:
        req = conn.execute("SELECT * FROM service_requests WHERE id = ?;", (request_id,)).fetchone()
        if not req:
            raise HTTPException(status_code=404, detail="الطلب غير موجود")
        assert_user_in_building(conn, user, req["building_id"])

        if req["status"] not in ("published", "offers_received"):
            raise HTTPException(
                status_code=400,
                detail="هذا الطلب لم يعد متاحاً لتقديم عروض جديدة",
            )

        existing = conn.execute(
            "SELECT id, status FROM provider_offers WHERE request_id = ? AND provider_id = ? AND status IN ('pending', 'counter_requested');",
            (request_id, user["id"]),
        ).fetchone()
        if existing:
            raise HTTPException(
                status_code=400,
                detail="لديك عرض نشط بالفعل على هذا الطلب",
            )

        total_est = round(payload.service_fee + payload.estimated_items_cost, 2)
        cur = conn.execute(
            """
            INSERT INTO provider_offers (
                request_id, building_id, provider_id, service_fee, estimated_items_cost,
                total_estimated_cost, estimated_arrival_minutes, estimated_completion_text,
                availability_note, notes, cost_breakdown_json, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending');
            """,
            (
                request_id,
                req["building_id"],
                user["id"],
                payload.service_fee,
                payload.estimated_items_cost,
                total_est,
                payload.estimated_arrival_minutes,
                payload.estimated_completion_text or f"خلال {payload.estimated_arrival_minutes} دقيقة",
                payload.availability_note,
                payload.notes,
                json.dumps(payload.cost_breakdown or [], ensure_ascii=False),
            ),
        )
        offer_id = cur.lastrowid

        if req["status"] == "published":
            conn.execute(
                "UPDATE service_requests SET status = 'offers_received', updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
                (request_id,),
            )
            _record_status(conn, request_id, "published", "offers_received", user["id"], "تم استلام أول عرض سعر")

        # Open or reuse private conversation between resident and provider
        conv = conn.execute(
            "SELECT id FROM conversations WHERE request_id = ? AND resident_id = ? AND provider_id = ?;",
            (request_id, req["resident_id"], user["id"]),
        ).fetchone()
        if not conv:
            conv_cur = conn.execute(
                "INSERT INTO conversations (building_id, request_id, resident_id, provider_id) VALUES (?, ?, ?, ?);",
                (req["building_id"], request_id, req["resident_id"], user["id"]),
            )
            conv_id = conv_cur.lastrowid
        else:
            conv_id = conv["id"]

        offer_summary = f"عرض سعر جديد: {payload.service_fee} ج.م خدمة + {payload.estimated_items_cost} ج.م مشتريات (الإجمالي {total_est} ج.م) — الوصول خلال {payload.estimated_arrival_minutes} دقيقة."
        conn.execute(
            """
            INSERT INTO messages (conversation_id, building_id, sender_id, message_type, content, metadata_json)
            VALUES (?, ?, ?, 'offer', ?, ?);
            """,
            (
                conv_id,
                req["building_id"],
                user["id"],
                offer_summary,
                json.dumps({"offer_id": offer_id, "total": total_est}, ensure_ascii=False),
            ),
        )
        conn.execute("UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?;", (conv_id,))

        create_notification(
            conn,
            building_id=req["building_id"],
            user_id=req["resident_id"],
            title="عرض سعر جديد على طلبك 💰",
            body=f"{user['full_name']} قدم عرضاً بقيمة {total_est} ج.م على ({req['title']})",
            notif_type="offer_received",
            reference_type="service_request",
            reference_id=request_id,
        )
        emit_ws_user(
            req["resident_id"],
            {"event": "offer_received", "request_id": request_id, "offer_id": offer_id},
        )
        return dict(conn.execute("SELECT * FROM provider_offers WHERE id = ?;", (offer_id,)).fetchone())


@router.post("/{request_id}/offers/{offer_id}/action")
def act_on_offer(
    request_id: int,
    offer_id: int,
    payload: OfferAction,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """قبول أو رفض أو التفاوض على عرض سعر، أو سحب العرض من مقدم الخدمة."""
    with get_db() as conn:
        req = conn.execute("SELECT * FROM service_requests WHERE id = ?;", (request_id,)).fetchone()
        offer = conn.execute(
            "SELECT * FROM provider_offers WHERE id = ? AND request_id = ?;",
            (offer_id, request_id),
        ).fetchone()
        if not req or not offer:
            raise HTTPException(status_code=404, detail="الطلب أو العرض غير موجود")
        assert_user_in_building(conn, user, req["building_id"])

        if payload.action == "withdraw":
            if offer["provider_id"] != user["id"]:
                raise HTTPException(status_code=403, detail="فقط صاحب العرض يمكنه سحبه")
            if offer["status"] not in ("pending", "counter_requested"):
                raise HTTPException(status_code=400, detail="لا يمكن سحب هذا العرض")
            conn.execute(
                "UPDATE provider_offers SET status = 'withdrawn', updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
                (offer_id,),
            )
            return {"offer_id": offer_id, "status": "withdrawn"}

        # Resident actions: accept, reject, counter
        if req["resident_id"] != user["id"] and user["role"] != "super_admin":
            raise HTTPException(status_code=403, detail="فقط صاحب الطلب يمكنه قبول أو رفض العروض")

        if payload.action == "accept":
            if req["status"] not in ("published", "offers_received"):
                raise HTTPException(status_code=400, detail="تم قبول عرض آخر لهذا الطلب بالفعل")
            if offer["status"] not in ("pending", "counter_requested"):
                raise HTTPException(status_code=400, detail="هذا العرض غير صالح للقبول")

            final_service_fee = (
                offer["counter_offer_price"]
                if offer["status"] == "counter_requested" and offer["counter_offer_price"] is not None
                else offer["service_fee"]
            )
            conn.execute(
                "UPDATE provider_offers SET status = 'accepted', service_fee = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
                (final_service_fee, offer_id),
            )
            other_offers = conn.execute(
                "SELECT id, provider_id FROM provider_offers WHERE request_id = ? AND id != ? AND status IN ('pending', 'counter_requested');",
                (request_id, offer_id),
            ).fetchall()
            conn.execute(
                "UPDATE provider_offers SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE request_id = ? AND id != ? AND status IN ('pending', 'counter_requested');",
                (request_id, offer_id),
            )

            conn.execute(
                """
                UPDATE service_requests
                SET assigned_provider_id = ?, accepted_offer_id = ?, status = 'provider_assigned', updated_at = CURRENT_TIMESTAMP
                WHERE id = ?;
                """,
                (offer["provider_id"], offer_id, request_id),
            )
            _record_status(conn, request_id, req["status"], "offer_accepted", user["id"], "تم قبول عرض السعر")
            _record_status(conn, request_id, "offer_accepted", "provider_assigned", user["id"], "تم تعيين مقدم الخدمة")

            # Ensure initial payment row exists (not paid until verified!)
            existing_pay = conn.execute("SELECT id FROM payments WHERE request_id = ?;", (request_id,)).fetchone()
            if not existing_pay:
                conn.execute(
                    """
                    INSERT INTO payments (
                        building_id, request_id, resident_id, provider_id, items_cost, service_fee,
                        tip_amount, total_amount, payment_method, status
                    ) VALUES (?, ?, ?, ?, ?, ?, 0.0, ?, ?, 'pending_bill');
                    """,
                    (
                        req["building_id"],
                        request_id,
                        req["resident_id"],
                        offer["provider_id"],
                        offer["estimated_items_cost"],
                        final_service_fee,
                        round(offer["estimated_items_cost"] + final_service_fee, 2),
                        req["payment_method"],
                    ),
                )

            create_notification(
                conn,
                building_id=req["building_id"],
                user_id=offer["provider_id"],
                title="تم قبول عرضك! 🎉",
                body=f"وافق الساكن على عرضك لطلب ({req['title']}) — يمكنك البدء الآن",
                notif_type="offer_accepted",
                reference_type="service_request",
                reference_id=request_id,
            )
            for other in other_offers:
                create_notification(
                    conn,
                    building_id=req["building_id"],
                    user_id=other["provider_id"],
                    title="تم اختيار عرض آخر",
                    body=f"اختار الساكن عرضاً آخر لطلب ({req['title']})",
                    notif_type="offer_rejected",
                    reference_type="service_request",
                    reference_id=request_id,
                )
            write_audit_log(
                conn, req["building_id"], user["id"], "offer_accepted", "service_request", request_id, {"offer_id": offer_id}
            )
            return {"request_id": request_id, "offer_id": offer_id, "status": "provider_assigned"}

        if payload.action == "reject":
            conn.execute(
                "UPDATE provider_offers SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
                (offer_id,),
            )
            create_notification(
                conn,
                building_id=req["building_id"],
                user_id=offer["provider_id"],
                title="تم رفض العرض",
                body=f"اعتذر الساكن عن عرضك لطلب ({req['title']})",
                notif_type="offer_rejected",
                reference_type="service_request",
                reference_id=request_id,
            )
            return {"offer_id": offer_id, "status": "rejected"}

        # Counter offer
        if payload.counter_offer_price is None:
            raise HTTPException(status_code=400, detail="يرجى تحديد السعر المقترح للتفاوض")
        conn.execute(
            """
            UPDATE provider_offers
            SET status = 'counter_requested', counter_offer_price = ?, counter_note = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (payload.counter_offer_price, payload.note or "", offer_id),
        )
        create_notification(
            conn,
            building_id=req["building_id"],
            user_id=offer["provider_id"],
            title="طلب تفاوض على السعر 🤝",
            body=f"اقترح الساكن أجرة خدمة {payload.counter_offer_price} ج.م لطلب ({req['title']})",
            notif_type="offer_counter",
            reference_type="service_request",
            reference_id=request_id,
        )
        return {"offer_id": offer_id, "status": "counter_requested", "counter_offer_price": payload.counter_offer_price}


@router.patch("/{request_id}/status")
def transition_request_status(
    request_id: int,
    payload: RequestStatusTransition,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تحديث حالة الطلب وفق دورة الحياة المعتمدة وسجل التغييرات الكامل."""
    with get_db() as conn:
        req = conn.execute("SELECT * FROM service_requests WHERE id = ?;", (request_id,)).fetchone()
        if not req:
            raise HTTPException(status_code=404, detail="الطلب غير موجود")
        assert_user_in_building(conn, user, req["building_id"])

        old_status = req["status"]
        new_status = payload.status
        if new_status == old_status:
            return get_service_request_detail(request_id, user)

        allowed_next = VALID_TRANSITIONS.get(old_status, set())
        if new_status not in allowed_next and user["role"] != "super_admin":
            raise HTTPException(
                status_code=400,
                detail=f"لا يمكن الانتقال من ({old_status}) إلى ({new_status})",
            )

        is_resident = req["resident_id"] == user["id"]
        is_assigned_provider = req["assigned_provider_id"] == user["id"]
        is_admin = user["role"] in ("building_admin", "super_admin")

        # Role permissions on lifecycle transitions
        if new_status in ("provider_on_the_way", "in_progress", "completed_by_provider"):
            if not (is_assigned_provider or is_admin):
                raise HTTPException(status_code=403, detail="فقط مقدم الخدمة المعين يمكنه تحديث هذه المرحلة")
        elif new_status == "confirmed_by_resident":
            if not (is_resident or is_admin):
                raise HTTPException(status_code=403, detail="فقط الساكن صاحب الطلب يمكنه تأكيد إتمام الخدمة")
        elif new_status == "cancelled":
            if not (is_resident or is_admin or (is_assigned_provider and old_status in ("offer_accepted", "provider_assigned"))):
                raise HTTPException(status_code=403, detail="غير مصرح لك بإلغاء هذا الطلب في هذه المرحلة")
            if old_status in ("in_progress", "completed_by_provider", "confirmed_by_resident") and not is_admin:
                raise HTTPException(status_code=400, detail="لا يمكن إلغاء الطلب بعد بدء التنفيذ الفعلي؛ يمكنك فتح نزاع بدلاً من ذلك")
        elif new_status == "disputed":
            if not (is_resident or is_assigned_provider or is_admin):
                raise HTTPException(status_code=403, detail="غير مصرح لك بفتح نزاع على هذا الطلب")

        cancel_reason = payload.cancellation_reason if new_status == "cancelled" else req["cancellation_reason"]
        cancelled_by = user["id"] if new_status == "cancelled" else req["cancelled_by"]

        conn.execute(
            """
            UPDATE service_requests
            SET status = ?, cancellation_reason = ?, cancelled_by = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (new_status, cancel_reason, cancelled_by, request_id),
        )
        _record_status(conn, request_id, old_status, new_status, user["id"], payload.note or cancel_reason or "")

        if new_status == "confirmed_by_resident" and req["assigned_provider_id"]:
            conn.execute(
                "UPDATE user_profiles SET completed_jobs_count = completed_jobs_count + 1 WHERE user_id = ?;",
                (req["assigned_provider_id"],),
            )

        if new_status == "disputed":
            conn.execute(
                """
                INSERT INTO reports (building_id, reporter_id, target_user_id, request_id, report_type, subject, details)
                VALUES (?, ?, ?, ?, 'dispute', ?, ?);
                """,
                (
                    req["building_id"],
                    user["id"],
                    req["assigned_provider_id"] if is_resident else req["resident_id"],
                    request_id,
                    f"نزاع على الطلب: {req['title']}",
                    payload.note or "لم يتم تنفيذ الخدمة كما هو متفق عليه",
                ),
            )

        # Notifications
        status_msgs = {
            "provider_on_the_way": ("مقدم الخدمة في الطريق إليك 🚶", f"تحرك لتنفيذ طلب ({req['title']})"),
            "in_progress": ("جاري تنفيذ خدمتك الآن ⚙️", f"بدأ العمل على طلب ({req['title']})"),
            "completed_by_provider": ("أنهى مقدم الخدمة الطلب ✅", f"يرجى مراجعة وتأكيد إتمام طلب ({req['title']})"),
            "confirmed_by_resident": ("تم تأكيد إتمام الخدمة بنجاح 🎉", f"أكد الساكن استلام وإتمام ({req['title']})"),
            "cancelled": ("تم إلغاء الطلب ❌", f"تم إلغاء ({req['title']})"),
            "disputed": ("تم فتح بلاغ نزاع ⚠️", f"تم تحويل الطلب ({req['title']}) لمراجعة الإدارة"),
        }
        if new_status in status_msgs:
            title, body = status_msgs[new_status]
            target_id = req["resident_id"] if is_assigned_provider else req["assigned_provider_id"]
            if target_id:
                create_notification(
                    conn,
                    building_id=req["building_id"],
                    user_id=target_id,
                    title=title,
                    body=body,
                    notif_type="status_update",
                    reference_type="service_request",
                    reference_id=request_id,
                )
        emit_ws_building(req["building_id"], {"event": "request_status", "request_id": request_id, "status": new_status})
        return get_service_request_detail(request_id, user)
