import json
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.core.database import get_db
from app.core.deps import (
    assert_user_in_building,
    get_current_user,
    mask_phone,
    resolve_building_id,
    write_audit_log,
)
from app.core.security import generate_invite_code
from app.schemas.models import (
    AnnouncementCreate,
    AnnouncementUpdate,
    BuildingCreate,
    BuildingUpdate,
)
from app.services.realtime import notify_building_residents

router = APIRouter(prefix="/api/buildings", tags=["Buildings, Directory & Announcements"])


@router.get("/my")
def list_my_buildings(user: Dict[str, Any] = Depends(get_current_user)):
    """عرض العمارات المصرح للمستخدم بالوصول إليها فقط (عزل تام بين العمارات)."""
    with get_db() as conn:
        if user["role"] == "super_admin":
            rows = conn.execute(
                """
                SELECT b.*, s.plan_code, s.plan_name_ar, s.status AS subscription_status,
                       (SELECT COUNT(*) FROM building_memberships m WHERE m.building_id = b.id AND m.role_in_building = 'resident' AND m.status = 'approved') AS residents_count,
                       (SELECT COUNT(*) FROM building_memberships m WHERE m.building_id = b.id AND m.role_in_building = 'provider' AND m.status = 'approved') AS providers_count,
                       (SELECT COUNT(*) FROM service_requests r WHERE r.building_id = b.id) AS requests_count
                FROM buildings b
                LEFT JOIN subscriptions s ON s.building_id = b.id
                ORDER BY b.id ASC;
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT b.*, bm.role_in_building, bm.status AS membership_status,
                       s.plan_code, s.plan_name_ar, s.status AS subscription_status,
                       (SELECT COUNT(*) FROM building_memberships m WHERE m.building_id = b.id AND m.role_in_building = 'resident' AND m.status = 'approved') AS residents_count,
                       (SELECT COUNT(*) FROM building_memberships m WHERE m.building_id = b.id AND m.role_in_building = 'provider' AND m.status = 'approved') AS providers_count,
                       (SELECT COUNT(*) FROM service_requests r WHERE r.building_id = b.id) AS requests_count
                FROM buildings b
                JOIN building_memberships bm ON bm.building_id = b.id
                LEFT JOIN subscriptions s ON s.building_id = b.id
                WHERE bm.user_id = ? AND bm.status = 'approved'
                ORDER BY b.id ASC;
                """,
                (user["id"],),
            ).fetchall()
        result = []
        for r in rows:
            item = dict(r)
            try:
                item["building_info"] = json.loads(item.pop("building_info_json") or "{}")
            except Exception:
                item["building_info"] = {}
            result.append(item)
        return result


@router.get("/{building_id}/details")
def get_building_details(
    building_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """تفاصيل العمارة ومرافقها واشتراكها."""
    with get_db() as conn:
        assert_user_in_building(conn, user, building_id)
        b = conn.execute(
            """
            SELECT b.*, s.plan_code, s.plan_name_ar, s.max_residents, s.max_providers, s.status AS subscription_status
            FROM buildings b
            LEFT JOIN subscriptions s ON s.building_id = b.id
            WHERE b.id = ?;
            """,
            (building_id,),
        ).fetchone()
        if not b:
            raise HTTPException(status_code=404, detail="العمارة غير موجودة")
        data = dict(b)
        try:
            data["building_info"] = json.loads(data.pop("building_info_json") or "{}")
        except Exception:
            data["building_info"] = {}
        return data


@router.put("/{building_id}")
def update_building_info(
    building_id: int,
    payload: BuildingUpdate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تحديث معلومات العمارة بواسطة مدير العمارة أو مدير المنصة."""
    with get_db() as conn:
        resolve_building_id(conn, user, building_id, require_admin=True)
        existing = conn.execute("SELECT * FROM buildings WHERE id = ?;", (building_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="العمارة غير موجودة")
        info_json = (
            json.dumps(payload.building_info, ensure_ascii=False)
            if payload.building_info is not None
            else existing["building_info_json"]
        )
        conn.execute(
            """
            UPDATE buildings
            SET name = COALESCE(?, name),
                address = COALESCE(?, address),
                city = COALESCE(?, city),
                district = COALESCE(?, district),
                floors_count = COALESCE(?, floors_count),
                units_count = COALESCE(?, units_count),
                water_pump_status = COALESCE(?, water_pump_status),
                elevator_status = COALESCE(?, elevator_status),
                monthly_maintenance_fee = COALESCE(?, monthly_maintenance_fee),
                building_info_json = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (
                payload.name,
                payload.address,
                payload.city,
                payload.district,
                payload.floors_count,
                payload.units_count,
                payload.water_pump_status,
                payload.elevator_status,
                payload.monthly_maintenance_fee,
                info_json,
                building_id,
            ),
        )
        write_audit_log(conn, building_id, user["id"], "building_updated", "building", building_id)
        return dict(conn.execute("SELECT * FROM buildings WHERE id = ?;", (building_id,)).fetchone())


@router.post("/{building_id}/rotate-invite-code")
def rotate_invite_code(
    building_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """إصدار كود دعوة جديد للعمارة."""
    with get_db() as conn:
        resolve_building_id(conn, user, building_id, require_admin=True)
        b = conn.execute("SELECT name FROM buildings WHERE id = ?;", (building_id,)).fetchone()
        new_code = generate_invite_code(b["name"][:4] if b else "BLDG")
        conn.execute(
            "UPDATE buildings SET invite_code = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
            (new_code, building_id),
        )
        write_audit_log(
            conn, building_id, user["id"], "invite_code_rotated", "building", building_id, {"invite_code": new_code}
        )
        return {"building_id": building_id, "invite_code": new_code}


@router.get("/{building_id}/directory")
def get_building_directory(
    building_id: int,
    role_filter: Optional[str] = Query(default=None, alias="role"),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """دليل سكان ومقدمي خدمات العمارة مع مراعاة الخصوصية والصلاحيات."""
    with get_db() as conn:
        membership = assert_user_in_building(conn, user, building_id)
        is_admin = user["role"] == "super_admin" or (
            membership and membership["role_in_building"] == "building_admin"
        )
        query = """
            SELECT u.id, u.full_name, u.phone, u.avatar_url, u.role, u.is_verified,
                   bm.role_in_building, bm.apartment_number, bm.floor_number, bm.status AS membership_status, bm.joined_at,
                   up.bio_experience, up.services_offered_json, up.availability_status,
                   up.rating_avg, up.rating_count, up.completed_jobs_count
            FROM building_memberships bm
            JOIN users u ON u.id = bm.user_id
            LEFT JOIN user_profiles up ON up.user_id = u.id
            WHERE bm.building_id = ? AND u.is_suspended = 0
        """
        params = [building_id]
        if not is_admin:
            query += " AND bm.status = 'approved'"
        if role_filter:
            query += " AND bm.role_in_building = ?"
            params.append(role_filter)
        query += " ORDER BY bm.role_in_building DESC, bm.floor_number ASC, u.full_name ASC;"

        rows = conn.execute(query, params).fetchall()
        results = []
        for r in rows:
            item = dict(r)
            # Only admins or the user themselves see full resident phone numbers; providers are visible for approved members if verified
            if not is_admin and item["id"] != user["id"] and item["role_in_building"] != "provider":
                item["phone"] = mask_phone(item["phone"])
            try:
                item["services_offered"] = json.loads(item.pop("services_offered_json") or "[]")
            except Exception:
                item["services_offered"] = []
            results.append(item)
        return results


@router.patch("/{building_id}/memberships/{user_id}")
def manage_membership(
    building_id: int,
    user_id: int,
    new_status: str = Query(..., pattern="^(approved|rejected|suspended)$"),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """موافقة أو رفض أو إيقاف عضوية ساكن أو مقدم خدمة داخل العمارة."""
    with get_db() as conn:
        resolve_building_id(conn, user, building_id, require_admin=True)
        existing = conn.execute(
            "SELECT * FROM building_memberships WHERE building_id = ? AND user_id = ?;",
            (building_id, user_id),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="العضوية غير موجودة")
        conn.execute(
            "UPDATE building_memberships SET status = ? WHERE building_id = ? AND user_id = ?;",
            (new_status, building_id, user_id),
        )
        write_audit_log(
            conn,
            building_id,
            user["id"],
            f"membership_{new_status}",
            "building_membership",
            existing["id"],
            {"target_user_id": user_id},
        )
        return {"building_id": building_id, "user_id": user_id, "status": new_status}


# --- Announcements ---
@router.get("/{building_id}/announcements")
def list_announcements(
    building_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """عرض إعلانات العمارة المعزولة."""
    with get_db() as conn:
        assert_user_in_building(conn, user, building_id)
        rows = conn.execute(
            """
            SELECT a.*, u.full_name AS author_name, u.role AS author_role
            FROM announcements a
            JOIN users u ON u.id = a.author_id
            WHERE a.building_id = ?
            ORDER BY a.is_pinned DESC, a.created_at DESC;
            """,
            (building_id,),
        ).fetchall()
        return [dict(r) for r in rows]


@router.post("/{building_id}/announcements", status_code=status.HTTP_201_CREATED)
def create_announcement(
    building_id: int,
    payload: AnnouncementCreate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """نشر إعلان جديد لسكان العمارة (مدير العمارة أو البواب المعتمد)."""
    with get_db() as conn:
        membership = assert_user_in_building(conn, user, building_id)
        allowed = user["role"] == "super_admin" or (
            membership and membership["role_in_building"] in ("building_admin", "provider")
        )
        if not allowed:
            raise HTTPException(
                status_code=403, detail="نشر الإعلانات متاح لمدير العمارة أو البواب المعتمد فقط"
            )
        cur = conn.execute(
            """
            INSERT INTO announcements (building_id, author_id, title, content, priority, is_pinned)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                building_id,
                user["id"],
                payload.title.strip(),
                payload.content.strip(),
                payload.priority,
                int(payload.is_pinned),
            ),
        )
        ann_id = cur.lastrowid
        notify_building_residents(
            conn,
            building_id=building_id,
            title=f"📢 إعلان بالعمارة: {payload.title.strip()}",
            body=payload.content.strip()[:160],
            notif_type="announcement",
            reference_type="announcement",
            reference_id=ann_id,
            exclude_user_id=user["id"],
        )
        row = conn.execute(
            """
            SELECT a.*, u.full_name AS author_name, u.role AS author_role
            FROM announcements a JOIN users u ON u.id = a.author_id WHERE a.id = ?;
            """,
            (ann_id,),
        ).fetchone()
        return dict(row)


@router.patch("/{building_id}/announcements/{ann_id}")
def update_announcement(
    building_id: int,
    ann_id: int,
    payload: AnnouncementUpdate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تعديل أو تثبيت/إلغاء تثبيت إعلان."""
    with get_db() as conn:
        membership = assert_user_in_building(conn, user, building_id)
        existing = conn.execute(
            "SELECT * FROM announcements WHERE id = ? AND building_id = ?;",
            (ann_id, building_id),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="الإعلان غير موجود")
        is_admin = user["role"] == "super_admin" or (
            membership and membership["role_in_building"] == "building_admin"
        )
        if not is_admin and existing["author_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="لا تملك صلاحية تعديل هذا الإعلان")

        conn.execute(
            """
            UPDATE announcements
            SET title = COALESCE(?, title),
                content = COALESCE(?, content),
                priority = COALESCE(?, priority),
                is_pinned = COALESCE(?, is_pinned),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (
                payload.title,
                payload.content,
                payload.priority,
                int(payload.is_pinned) if payload.is_pinned is not None else None,
                ann_id,
            ),
        )
        row = conn.execute(
            """
            SELECT a.*, u.full_name AS author_name, u.role AS author_role
            FROM announcements a JOIN users u ON u.id = a.author_id WHERE a.id = ?;
            """,
            (ann_id,),
        ).fetchone()
        return dict(row)


@router.delete("/{building_id}/announcements/{ann_id}")
def delete_announcement(
    building_id: int, ann_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """حذف إعلان من لوحة العمارة."""
    with get_db() as conn:
        membership = assert_user_in_building(conn, user, building_id)
        existing = conn.execute(
            "SELECT * FROM announcements WHERE id = ? AND building_id = ?;",
            (ann_id, building_id),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="الإعلان غير موجود")
        is_admin = user["role"] == "super_admin" or (
            membership and membership["role_in_building"] == "building_admin"
        )
        if not is_admin and existing["author_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="لا تملك صلاحية حذف هذا الإعلان")
        conn.execute("DELETE FROM announcements WHERE id = ?;", (ann_id,))
        return {"deleted": True, "id": ann_id}
