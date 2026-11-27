import json
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, status
from app.core.database import get_db
from app.core.deps import assert_user_in_building, get_current_user
from app.schemas.models import ReportCreate, ReviewCreate
from app.services.realtime import create_notification

router = APIRouter(prefix="/api/reviews", tags=["Reviews, Provider Profiles & Reports"])


@router.get("/provider/{provider_id}")
def get_provider_public_profile(
    provider_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """الملف العام لمقدم الخدمة متضمناً التقييمات والخدمات والأعمال المكتملة."""
    with get_db() as conn:
        prov = conn.execute(
            """
            SELECT u.id, u.full_name, u.avatar_url, u.is_verified, u.role,
                   up.bio_experience, up.services_offered_json, up.availability_status,
                   up.rating_avg, up.rating_count, up.completed_jobs_count
            FROM users u
            LEFT JOIN user_profiles up ON up.user_id = u.id
            WHERE u.id = ? AND u.role = 'provider' AND u.is_suspended = 0;
            """,
            (provider_id,),
        ).fetchone()
        if not prov:
            raise HTTPException(status_code=404, detail="مقدم الخدمة غير موجود")

        data = dict(prov)
        try:
            data["services_offered"] = json.loads(data.pop("services_offered_json") or "[]")
        except Exception:
            data["services_offered"] = []

        reviews = conn.execute(
            """
            SELECT rev.*, r.full_name AS resident_name, sr.title AS request_title, sr.category_slug
            FROM reviews rev
            JOIN users r ON r.id = rev.resident_id
            JOIN service_requests sr ON sr.id = rev.request_id
            WHERE rev.provider_id = ?
            ORDER BY rev.created_at DESC;
            """,
            (provider_id,),
        ).fetchall()
        data["reviews"] = [dict(rv) for rv in reviews]
        return data


@router.post("", status_code=status.HTTP_201_CREATED)
def submit_review(
    payload: ReviewCreate, user: Dict[str, Any] = Depends(get_current_user)
):
    """تقييم مقدم الخدمة بعد تأكيد إتمام الخدمة فقط (لا يُسمح بتقييم طلب غير مكتمل)."""
    with get_db() as conn:
        req = conn.execute(
            "SELECT * FROM service_requests WHERE id = ?;", (payload.request_id,)
        ).fetchone()
        if not req:
            raise HTTPException(status_code=404, detail="الطلب غير موجود")
        assert_user_in_building(conn, user, req["building_id"])

        if req["resident_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="فقط الساكن صاحب الطلب يمكنه تقييم الخدمة")
        if req["status"] != "confirmed_by_resident":
            raise HTTPException(
                status_code=400,
                detail="يمكن التقييم فقط بعد تأكيد الساكن لإتمام الخدمة بالكامل",
            )
        if not req["assigned_provider_id"]:
            raise HTTPException(status_code=400, detail="لا يوجد مقدم خدمة معين لهذا الطلب")

        dup = conn.execute(
            "SELECT id FROM reviews WHERE request_id = ?;", (payload.request_id,)
        ).fetchone()
        if dup:
            raise HTTPException(status_code=400, detail="تم تقييم هذه الخدمة مسبقاً")

        cur = conn.execute(
            """
            INSERT INTO reviews (building_id, request_id, resident_id, provider_id, rating, comment)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                req["building_id"],
                payload.request_id,
                user["id"],
                req["assigned_provider_id"],
                payload.rating,
                payload.comment.strip(),
            ),
        )
        stats = conn.execute(
            "SELECT AVG(rating) AS avg_r, COUNT(*) AS cnt FROM reviews WHERE provider_id = ?;",
            (req["assigned_provider_id"],),
        ).fetchone()
        conn.execute(
            "UPDATE user_profiles SET rating_avg = ?, rating_count = ? WHERE user_id = ?;",
            (round(stats["avg_r"] or 5.0, 2), stats["cnt"], req["assigned_provider_id"]),
        )

        create_notification(
            conn,
            building_id=req["building_id"],
            user_id=req["assigned_provider_id"],
            title=f"تقييم جديد ({payload.rating}/5 ⭐)",
            body=payload.comment.strip() or f"حصلت على تقييم {payload.rating} نجوم على طلب ({req['title']})",
            notif_type="new_review",
            reference_type="service_request",
            reference_id=payload.request_id,
        )
        return dict(conn.execute("SELECT * FROM reviews WHERE id = ?;", (cur.lastrowid,)).fetchone())


@router.post("/reports", status_code=status.HTTP_201_CREATED)
def submit_report(
    payload: ReportCreate, user: Dict[str, Any] = Depends(get_current_user)
):
    """الإبلاغ عن مشكلة أو نزاع للإدارة."""
    with get_db() as conn:
        b_id = payload.building_id or user.get("primary_building_id")
        if b_id:
            assert_user_in_building(conn, user, b_id)
        cur = conn.execute(
            """
            INSERT INTO reports (building_id, reporter_id, target_user_id, request_id, report_type, subject, details)
            VALUES (?, ?, ?, ?, ?, ?, ?);
            """,
            (
                b_id,
                user["id"],
                payload.target_user_id,
                payload.request_id,
                payload.report_type,
                payload.subject.strip(),
                payload.details.strip(),
            ),
        )
        return dict(conn.execute("SELECT * FROM reports WHERE id = ?;", (cur.lastrowid,)).fetchone())
