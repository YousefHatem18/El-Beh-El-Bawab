import json
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.core.database import get_db
from app.core.deps import require_roles, resolve_building_id, write_audit_log
from app.core.security import generate_invite_code
from app.schemas.models import (
    BuildingCreate,
    CategoryCreate,
    ReportResolve,
    SubscriptionUpdate,
)

router = APIRouter(prefix="/api/admin", tags=["Building & Platform Super Admin"])


# --- Building Admin & Super Admin ---
@router.get("/building/{building_id}/stats")
def get_building_admin_stats(
    building_id: int,
    user: Dict[str, Any] = Depends(require_roles("building_admin", "super_admin")),
):
    """إحصائيات العمارة لمدير العمارة أو مدير المنصة."""
    with get_db() as conn:
        resolve_building_id(conn, user, building_id, require_admin=(user["role"] == "building_admin"))
        counts = conn.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM building_memberships WHERE building_id = ? AND role_in_building = 'resident' AND status = 'approved') AS residents_count,
                (SELECT COUNT(*) FROM building_memberships WHERE building_id = ? AND role_in_building = 'provider' AND status = 'approved') AS providers_count,
                (SELECT COUNT(*) FROM building_memberships WHERE building_id = ? AND status = 'pending') AS pending_memberships,
                (SELECT COUNT(*) FROM service_requests WHERE building_id = ?) AS total_requests,
                (SELECT COUNT(*) FROM service_requests WHERE building_id = ? AND status IN ('published','offers_received','provider_assigned','provider_on_the_way','in_progress','completed_by_provider')) AS active_requests,
                (SELECT COUNT(*) FROM service_requests WHERE building_id = ? AND status = 'confirmed_by_resident') AS completed_requests,
                (SELECT COALESCE(SUM(total_amount), 0) FROM payments WHERE building_id = ? AND status = 'verified_paid') AS total_verified_payments;
            """,
            (building_id, building_id, building_id, building_id, building_id, building_id, building_id),
        ).fetchone()
        return dict(counts)


# --- Platform Super Admin Only ---
@router.get("/overview")
def get_platform_overview(user: Dict[str, Any] = Depends(require_roles("super_admin"))):
    """نظرة عامة على إحصائيات المنصة بالكامل لمدير المنصة."""
    with get_db() as conn:
        stats = conn.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM buildings) AS total_buildings,
                (SELECT COUNT(*) FROM buildings WHERE is_active = 1) AS active_buildings,
                (SELECT COUNT(*) FROM users) AS total_users,
                (SELECT COUNT(*) FROM users WHERE role = 'provider' AND is_verified = 0) AS unverified_providers,
                (SELECT COUNT(*) FROM service_requests) AS total_requests,
                (SELECT COUNT(*) FROM service_requests WHERE status = 'confirmed_by_resident') AS completed_requests,
                (SELECT COUNT(*) FROM reports WHERE status IN ('open', 'investigating')) AS open_reports,
                (SELECT COALESCE(SUM(total_amount), 0) FROM payments WHERE status = 'verified_paid') AS total_gmv;
            """
        ).fetchone()
        return dict(stats)


@router.get("/buildings")
def admin_list_buildings(user: Dict[str, Any] = Depends(require_roles("super_admin"))):
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT b.*,
                   s.plan_code, s.plan_name_ar, s.max_residents, s.max_providers, s.monthly_price_egp, s.status AS subscription_status,
                   (SELECT COUNT(*) FROM building_memberships m WHERE m.building_id = b.id AND m.role_in_building = 'resident' AND m.status = 'approved') AS residents_count,
                   (SELECT COUNT(*) FROM building_memberships m WHERE m.building_id = b.id AND m.role_in_building = 'provider' AND m.status = 'approved') AS providers_count,
                   (SELECT COUNT(*) FROM service_requests r WHERE r.building_id = b.id) AS requests_count
            FROM buildings b
            LEFT JOIN subscriptions s ON s.building_id = b.id
            ORDER BY b.id DESC;
            """
        ).fetchall()
        return [dict(r) for r in rows]


@router.post("/buildings", status_code=status.HTTP_201_CREATED)
def admin_create_building(
    payload: BuildingCreate, user: Dict[str, Any] = Depends(require_roles("super_admin"))
):
    invite_code = (payload.invite_code or generate_invite_code(payload.name[:4])).strip().upper()
    with get_db() as conn:
        dup = conn.execute(
            "SELECT id FROM buildings WHERE UPPER(invite_code) = ?;", (invite_code,)
        ).fetchone()
        if dup:
            raise HTTPException(status_code=400, detail="كود الدعوة مستخدم بالفعل لعمارة أخرى")
        cur = conn.execute(
            """
            INSERT INTO buildings (name, address, city, district, invite_code, floors_count, units_count, monthly_maintenance_fee)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                payload.name.strip(),
                payload.address.strip(),
                payload.city.strip(),
                payload.district.strip(),
                invite_code,
                payload.floors_count,
                payload.units_count,
                payload.monthly_maintenance_fee,
            ),
        )
        b_id = cur.lastrowid
        conn.execute(
            """
            INSERT INTO subscriptions (building_id, plan_code, plan_name_ar, max_residents, max_providers, monthly_price_egp)
            VALUES (?, 'free', 'الباقة المجانية (MVP)', 50, 10, 0.0);
            """,
            (b_id,),
        )
        write_audit_log(conn, b_id, user["id"], "admin_created_building", "building", b_id)
        return dict(conn.execute("SELECT * FROM buildings WHERE id = ?;", (b_id,)).fetchone())


@router.get("/users")
def admin_list_users(
    role: Optional[str] = Query(default=None),
    user: Dict[str, Any] = Depends(require_roles("super_admin")),
):
    with get_db() as conn:
        sql = """
            SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_verified, u.is_suspended, u.created_at,
                   up.rating_avg, up.completed_jobs_count, up.availability_status,
                   GROUP_CONCAT(b.name, '، ') AS buildings_list
            FROM users u
            LEFT JOIN user_profiles up ON up.user_id = u.id
            LEFT JOIN building_memberships bm ON bm.user_id = u.id AND bm.status = 'approved'
            LEFT JOIN buildings b ON b.id = bm.building_id
            WHERE 1=1
        """
        params = []
        if role:
            sql += " AND u.role = ?"
            params.append(role)
        sql += " GROUP BY u.id ORDER BY u.id DESC;"
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.patch("/users/{target_user_id}/verify")
def admin_verify_user(
    target_user_id: int,
    verified: bool = Query(default=True),
    user: Dict[str, Any] = Depends(require_roles("super_admin")),
):
    with get_db() as conn:
        row = conn.execute("SELECT id FROM users WHERE id = ?;", (target_user_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="المستخدم غير موجود")
        conn.execute(
            "UPDATE users SET is_verified = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
            (int(verified), target_user_id),
        )
        write_audit_log(conn, None, user["id"], "user_verification_changed", "user", target_user_id, {"verified": verified})
        return {"user_id": target_user_id, "is_verified": verified}


@router.patch("/users/{target_user_id}/suspend")
def admin_suspend_user(
    target_user_id: int,
    suspended: bool = Query(default=True),
    user: Dict[str, Any] = Depends(require_roles("super_admin")),
):
    if target_user_id == user["id"]:
        raise HTTPException(status_code=400, detail="لا يمكنك إيقاف حسابك الحالي")
    with get_db() as conn:
        row = conn.execute("SELECT id FROM users WHERE id = ?;", (target_user_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="المستخدم غير موجود")
        conn.execute(
            "UPDATE users SET is_suspended = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
            (int(suspended), target_user_id),
        )
        write_audit_log(conn, None, user["id"], "user_suspension_changed", "user", target_user_id, {"suspended": suspended})
        return {"user_id": target_user_id, "is_suspended": suspended}


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def admin_create_category(
    payload: CategoryCreate, user: Dict[str, Any] = Depends(require_roles("super_admin"))
):
    with get_db() as conn:
        dup = conn.execute("SELECT id FROM service_categories WHERE slug = ?;", (payload.slug,)).fetchone()
        if dup:
            raise HTTPException(status_code=400, detail="الكود (slug) مسجل بالفعل")
        cur = conn.execute(
            """
            INSERT INTO service_categories (slug, name_ar, name_en, icon, description_ar, dynamic_schema_json, is_active, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, 1, 99);
            """,
            (
                payload.slug.strip(),
                payload.name_ar.strip(),
                payload.name_en.strip(),
                payload.icon,
                payload.description_ar,
                json.dumps(payload.dynamic_schema, ensure_ascii=False),
            ),
        )
        return dict(conn.execute("SELECT * FROM service_categories WHERE id = ?;", (cur.lastrowid,)).fetchone())


@router.get("/reports")
def admin_list_reports(
    building_id: Optional[int] = Query(default=None),
    user: Dict[str, Any] = Depends(require_roles("building_admin", "super_admin")),
):
    with get_db() as conn:
        sql = """
            SELECT rep.*, u.full_name AS reporter_name, b.name AS building_name
            FROM reports rep
            JOIN users u ON u.id = rep.reporter_id
            LEFT JOIN buildings b ON b.id = rep.building_id
            WHERE 1=1
        """
        params = []
        if user["role"] == "building_admin":
            b_id = resolve_building_id(conn, user, building_id, require_admin=True)
            sql += " AND rep.building_id = ?"
            params.append(b_id)
        elif building_id is not None:
            sql += " AND rep.building_id = ?"
            params.append(building_id)
        sql += " ORDER BY rep.created_at DESC;"
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.patch("/reports/{report_id}")
def admin_resolve_report(
    report_id: int,
    payload: ReportResolve,
    user: Dict[str, Any] = Depends(require_roles("building_admin", "super_admin")),
):
    with get_db() as conn:
        rep = conn.execute("SELECT * FROM reports WHERE id = ?;", (report_id,)).fetchone()
        if not rep:
            raise HTTPException(status_code=404, detail="البلاغ غير موجود")
        if user["role"] == "building_admin" and rep["building_id"]:
            resolve_building_id(conn, user, rep["building_id"], require_admin=True)
        conn.execute(
            """
            UPDATE reports
            SET status = ?, resolution_note = ?, resolved_by = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (payload.status, payload.resolution_note, user["id"], report_id),
        )
        write_audit_log(conn, rep["building_id"], user["id"], "report_updated", "report", report_id, {"status": payload.status})
        return dict(conn.execute("SELECT * FROM reports WHERE id = ?;", (report_id,)).fetchone())


@router.put("/subscriptions/{building_id}")
def admin_update_subscription(
    building_id: int,
    payload: SubscriptionUpdate,
    user: Dict[str, Any] = Depends(require_roles("super_admin")),
):
    plan_names = {
        "free": "الباقة المجانية (MVP)",
        "pro": "الباقة الاحترافية للعمارات",
        "enterprise": "باقة الكمبوندات والمؤسسات",
    }
    with get_db() as conn:
        sub = conn.execute("SELECT * FROM subscriptions WHERE building_id = ?;", (building_id,)).fetchone()
        if not sub:
            raise HTTPException(status_code=404, detail="اشتراك العمارة غير موجود")
        conn.execute(
            """
            UPDATE subscriptions
            SET plan_code = ?, plan_name_ar = ?, max_residents = ?, max_providers = ?,
                monthly_price_egp = ?, status = ?, features_json = ?
            WHERE building_id = ?;
            """,
            (
                payload.plan_code,
                plan_names.get(payload.plan_code, payload.plan_code),
                payload.max_residents,
                payload.max_providers,
                payload.monthly_price_egp,
                payload.status,
                json.dumps(payload.features or {"ai_assistant": True, "chat": True, "wallet": True}, ensure_ascii=False),
                building_id,
            ),
        )
        write_audit_log(conn, building_id, user["id"], "subscription_updated", "subscription", sub["id"], {"plan": payload.plan_code})
        return dict(conn.execute("SELECT * FROM subscriptions WHERE building_id = ?;", (building_id,)).fetchone())


@router.get("/audit-logs")
def admin_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    user: Dict[str, Any] = Depends(require_roles("super_admin")),
):
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT al.*, u.full_name AS actor_name, b.name AS building_name
            FROM audit_logs al
            LEFT JOIN users u ON u.id = al.actor_user_id
            LEFT JOIN buildings b ON b.id = al.building_id
            ORDER BY al.created_at DESC, al.id DESC
            LIMIT ?;
            """,
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]
