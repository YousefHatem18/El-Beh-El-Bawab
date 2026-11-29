import json
import sqlite3
from typing import Any, Dict, List, Optional, Sequence
from fastapi import Depends, Header, HTTPException, status
from app.core.database import get_db
from app.core.security import verify_access_token


def mask_phone(phone: Optional[str]) -> str:
    if not phone:
        return ""
    s = str(phone)
    if len(s) <= 4:
        return "****"
    return f"{s[:3]}****{s[-3:]}"


def hydrate_user(conn: sqlite3.Connection, user_row: sqlite3.Row) -> Dict[str, Any]:
    user = dict(user_row)
    user.pop("password_hash", None)
    user.pop("reset_token", None)
    user.pop("reset_token_expires_at", None)

    profile_row = conn.execute(
        "SELECT * FROM user_profiles WHERE user_id = ?;", (user["id"],)
    ).fetchone()
    if profile_row:
        profile = dict(profile_row)
        try:
            profile["services_offered"] = json.loads(profile.pop("services_offered_json") or "[]")
        except Exception:
            profile["services_offered"] = []
        try:
            profile["favorite_provider_ids"] = json.loads(
                profile.pop("favorite_provider_ids_json") or "[]"
            )
        except Exception:
            profile["favorite_provider_ids"] = []
    else:
        profile = {
            "apartment_number": "",
            "floor_number": None,
            "bio_experience": "",
            "services_offered": [],
            "availability_status": "available",
            "rating_avg": 5.0,
            "rating_count": 0,
            "completed_jobs_count": 0,
            "favorite_provider_ids": [],
            "preferred_language": "ar",
        }

    memberships = [
        dict(m)
        for m in conn.execute(
            """
            SELECT bm.*, b.name AS building_name, b.invite_code, b.city, b.district, b.address
            FROM building_memberships bm
            JOIN buildings b ON b.id = bm.building_id
            WHERE bm.user_id = ?
            ORDER BY bm.id ASC;
            """,
            (user["id"],),
        ).fetchall()
    ]
    approved_building_ids = [
        m["building_id"] for m in memberships if m["status"] == "approved"
    ]
    user["profile"] = profile
    user["memberships"] = memberships
    user["approved_building_ids"] = approved_building_ids
    user["primary_building_id"] = approved_building_ids[0] if approved_building_ids else None
    return user


def get_current_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="يرجى تسجيل الدخول أولاً (Bearer token missing)",
        )
    token = authorization.split(" ", 1)[1].strip()
    claims = verify_access_token(token)
    if not claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="انتهت صلاحية الجلسة أو التوكن غير صالح",
        )
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE id = ?;", (claims["sub"],)
        ).fetchone()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="الحساب غير موجود",
            )
        if row["is_suspended"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="تم إيقاف هذا الحساب مؤقتاً من قبل الإدارة",
            )
        return hydrate_user(conn, row)


def require_roles(*allowed_roles: str):
    def _checker(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="ليست لديك صلاحية لتنفيذ هذا الإجراء",
            )
        return user

    return _checker


def resolve_building_id(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    requested_building_id: Optional[int],
    require_admin: bool = False,
) -> int:
    """Enforce multi-tenant building access for the current user."""
    if user["role"] == "super_admin":
        if requested_building_id:
            b = conn.execute(
                "SELECT id FROM buildings WHERE id = ?;", (requested_building_id,)
            ).fetchone()
            if not b:
                raise HTTPException(status_code=404, detail="العمارة غير موجودة")
            return int(requested_building_id)
        first = conn.execute("SELECT id FROM buildings ORDER BY id ASC LIMIT 1;").fetchone()
        if not first:
            raise HTTPException(status_code=404, detail="لا توجد عمارات مسجلة")
        return int(first["id"])

    target_id = requested_building_id or user.get("primary_building_id")
    if not target_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="أنت غير منضم لأي عمارة معتمدة بعد. يرجى الانضمام بكود العمارة.",
        )

    membership = conn.execute(
        """
        SELECT * FROM building_memberships
        WHERE building_id = ? AND user_id = ? AND status = 'approved';
        """,
        (target_id, user["id"]),
    ).fetchone()
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="غير مصرح لك بالوصول إلى بيانات هذه العمارة",
        )
    if require_admin and membership["role_in_building"] != "building_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="هذا الإجراء مخصص لمدير العمارة فقط",
        )
    return int(target_id)


def assert_user_in_building(
    conn: sqlite3.Connection, user: Dict[str, Any], building_id: int
) -> Optional[sqlite3.Row]:
    if user["role"] == "super_admin":
        return None
    membership = conn.execute(
        """
        SELECT * FROM building_memberships
        WHERE building_id = ? AND user_id = ? AND status = 'approved';
        """,
        (building_id, user["id"]),
    ).fetchone()
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="عزل البيانات: غير مصرح لك بالوصول إلى هذه العمارة",
        )
    return membership


def write_audit_log(
    conn: sqlite3.Connection,
    building_id: Optional[int],
    actor_user_id: Optional[int],
    action: str,
    entity_type: str,
    entity_id: Optional[int],
    details: Optional[Dict[str, Any]] = None,
) -> None:
    conn.execute(
        """
        INSERT INTO audit_logs (building_id, actor_user_id, action, entity_type, entity_id, details_json)
        VALUES (?, ?, ?, ?, ?, ?);
        """,
        (
            building_id,
            actor_user_id,
            action,
            entity_type,
            entity_id,
            json.dumps(details or {}, ensure_ascii=False),
        ),
    )
