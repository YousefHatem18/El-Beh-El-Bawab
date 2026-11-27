import json
import secrets
import time
from pathlib import Path
from typing import Dict, Any
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from app.core.config import UPLOAD_DIR
from app.core.database import get_db
from app.core.deps import get_current_user, hydrate_user, write_audit_log
from app.core.security import (
    create_access_token,
    generate_invite_code,
    generate_reset_token,
    hash_password,
    verify_password,
)
from app.schemas.models import (
    JoinBuildingRequest,
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    ProfileUpdate,
    RegisterRequest,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication & Profiles"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_account(payload: RegisterRequest):
    """إنشاء حساب جديد (ساكن / بواب ومقدم خدمة / مدير عمارة) والانضمام بكود العمارة."""
    phone = payload.phone.strip()
    email = payload.email.strip().lower() if payload.email else None

    with get_db() as conn:
        dup = conn.execute(
            "SELECT id FROM users WHERE phone = ? OR (email IS NOT NULL AND email = ?);",
            (phone, email),
        ).fetchone()
        if dup:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="رقم الهاتف أو البريد الإلكتروني مسجل بالفعل",
            )

        building = None
        membership_status = "approved"

        if payload.role == "building_admin" and payload.new_building_name:
            invite_code = generate_invite_code(payload.new_building_name[:4])
            cur_b = conn.execute(
                """
                INSERT INTO buildings (name, address, city, invite_code, floors_count, units_count)
                VALUES (?, ?, ?, ?, 10, 24);
                """,
                (
                    payload.new_building_name.strip(),
                    (payload.new_building_address or "العنوان مسجل").strip(),
                    (payload.new_building_city or "القاهرة").strip(),
                    invite_code,
                ),
            )
            b_id = cur_b.lastrowid
            conn.execute(
                """
                INSERT INTO subscriptions (building_id, plan_code, plan_name_ar, max_residents, max_providers, monthly_price_egp)
                VALUES (?, 'free', 'الباقة المجانية (MVP)', 50, 10, 0.0);
                """,
                (b_id,),
            )
            building = conn.execute("SELECT * FROM buildings WHERE id = ?;", (b_id,)).fetchone()
        else:
            if not payload.invite_code:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="كود دعوة العمارة مطلوب للانضمام (مثال: NILE-15)",
                )
            building = conn.execute(
                "SELECT * FROM buildings WHERE UPPER(invite_code) = UPPER(?) AND is_active = 1;",
                (payload.invite_code.strip(),),
            ).fetchone()
            if not building:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="كود العمارة غير صحيح أو غير نشط",
                )
            if payload.role == "provider":
                # Providers wait for building approval or auto-approved? Let's keep pending unless verified, or allow building admin approval.
                # For seamless onboarding in MVP, auto-approve resident, and mark provider membership approved if valid invite code while user.is_verified=0 until admin verifies.
                membership_status = "approved"

        pw_hash = hash_password(payload.password)
        is_verified = 1 if payload.role in ("resident", "building_admin") else 0

        cur_u = conn.execute(
            """
            INSERT INTO users (full_name, email, phone, password_hash, role, is_verified, is_suspended)
            VALUES (?, ?, ?, ?, ?, ?, 0);
            """,
            (payload.full_name.strip(), email, phone, pw_hash, payload.role, is_verified),
        )
        user_id = cur_u.lastrowid

        conn.execute(
            """
            INSERT INTO user_profiles (
                user_id, apartment_number, floor_number, bio_experience, services_offered_json, availability_status
            ) VALUES (?, ?, ?, ?, ?, 'available');
            """,
            (
                user_id,
                payload.apartment_number or ("" if payload.role == "provider" else "شقة جديدة"),
                payload.floor_number,
                payload.bio_experience or "",
                json.dumps(payload.services_offered or [], ensure_ascii=False),
            ),
        )

        conn.execute(
            """
            INSERT INTO building_memberships (building_id, user_id, role_in_building, apartment_number, floor_number, status)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                building["id"],
                user_id,
                payload.role,
                payload.apartment_number,
                payload.floor_number,
                membership_status,
            ),
        )

        write_audit_log(
            conn,
            building["id"],
            user_id,
            "user_registered",
            "user",
            user_id,
            {"role": payload.role, "invite_code": building["invite_code"]},
        )

        user_row = conn.execute("SELECT * FROM users WHERE id = ?;", (user_id,)).fetchone()
        hydrated = hydrate_user(conn, user_row)
        token = create_access_token({"sub": user_id, "role": payload.role})
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": hydrated,
            "building": dict(building),
        }


@router.post("/login")
def login(payload: LoginRequest):
    """تسجيل الدخول برقم الهاتف أو البريد الإلكتروني وكلمة المرور."""
    ident = payload.identifier.strip()
    with get_db() as conn:
        user_row = conn.execute(
            "SELECT * FROM users WHERE phone = ? OR LOWER(email) = LOWER(?);",
            (ident, ident),
        ).fetchone()
        if not user_row or not verify_password(payload.password, user_row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="بيانات الدخول غير صحيحة",
            )
        if user_row["is_suspended"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="تم إيقاف هذا الحساب من قبل إدارة المنصة",
            )
        hydrated = hydrate_user(conn, user_row)
        token = create_access_token({"sub": user_row["id"], "role": user_row["role"]})
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": hydrated,
        }


@router.post("/password-reset/request")
def request_password_reset(payload: PasswordResetRequest):
    """إنشاء رمز لإعادة تعيين كلمة المرور."""
    ident = payload.identifier.strip()
    with get_db() as conn:
        user_row = conn.execute(
            "SELECT id, full_name FROM users WHERE phone = ? OR LOWER(email) = LOWER(?);",
            (ident, ident),
        ).fetchone()
        if not user_row:
            # Avoid user enumeration while remaining clear in demo
            return {
                "message": "إذا كان الحساب مسجلاً، تم إرسال رابط/رمز إعادة التعيين.",
                "demo_reset_token": None,
            }
        token = generate_reset_token()
        expires = int(time.time()) + 1800
        conn.execute(
            "UPDATE users SET reset_token = ?, reset_token_expires_at = ? WHERE id = ?;",
            (token, expires, user_row["id"]),
        )
        return {
            "message": "تم إنشاء رمز إعادة تعيين كلمة المرور بنجاح (صالح لمدة ٣٠ دقيقة).",
            "demo_reset_token": token,
        }


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirm):
    """تأكيد إعادة تعيين كلمة المرور باستخدام الرمز."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, reset_token_expires_at FROM users WHERE reset_token = ?;",
            (payload.token.strip(),),
        ).fetchone()
        if not row or (row["reset_token_expires_at"] or 0) < int(time.time()):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="رمز إعادة التعيين غير صالح أو منتهي الصلاحية",
            )
        conn.execute(
            """
            UPDATE users
            SET password_hash = ?, reset_token = NULL, reset_token_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (hash_password(payload.new_password), row["id"]),
        )
        return {"message": "تم تحديث كلمة المرور بنجاح، يمكنك تسجيل الدخول الآن."}


@router.get("/me")
def get_me(user: Dict[str, Any] = Depends(get_current_user)):
    """جلب ملف المستخدم الحالي مع بيانات العمارات والملف الشخصي."""
    return user


@router.put("/profile")
def update_profile(
    payload: ProfileUpdate, user: Dict[str, Any] = Depends(get_current_user)
):
    """تحديث الملف الشخصي للمستخدم وحالة التواجد والخدمات."""
    with get_db() as conn:
        if payload.full_name is not None or payload.email is not None:
            new_name = payload.full_name.strip() if payload.full_name else user["full_name"]
            new_email = payload.email.strip().lower() if payload.email else user.get("email")
            conn.execute(
                "UPDATE users SET full_name = ?, email = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
                (new_name, new_email, user["id"]),
            )

        prof = user["profile"]
        apt = payload.apartment_number if payload.apartment_number is not None else prof.get("apartment_number")
        floor = payload.floor_number if payload.floor_number is not None else prof.get("floor_number")
        bio = payload.bio_experience if payload.bio_experience is not None else prof.get("bio_experience", "")
        services = (
            payload.services_offered
            if payload.services_offered is not None
            else prof.get("services_offered", [])
        )
        avail = (
            payload.availability_status
            if payload.availability_status is not None
            else prof.get("availability_status", "available")
        )
        lang = (
            payload.preferred_language
            if payload.preferred_language is not None
            else prof.get("preferred_language", "ar")
        )

        conn.execute(
            """
            UPDATE user_profiles
            SET apartment_number = ?, floor_number = ?, bio_experience = ?,
                services_offered_json = ?, availability_status = ?, preferred_language = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ?;
            """,
            (
                apt,
                floor,
                bio,
                json.dumps(services, ensure_ascii=False),
                avail,
                lang,
                user["id"],
            ),
        )
        if payload.apartment_number is not None or payload.floor_number is not None:
            conn.execute(
                """
                UPDATE building_memberships
                SET apartment_number = COALESCE(?, apartment_number),
                    floor_number = COALESCE(?, floor_number)
                WHERE user_id = ?;
                """,
                (payload.apartment_number, payload.floor_number, user["id"]),
            )
        updated = conn.execute("SELECT * FROM users WHERE id = ?;", (user["id"],)).fetchone()
        return hydrate_user(conn, updated)


@router.post("/profile/avatar")
async def upload_avatar(
    file: UploadFile = File(...), user: Dict[str, Any] = Depends(get_current_user)
):
    """رفع الصورة الشخصية للمستخدم."""
    ext = Path(file.filename or "avatar.png").suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp", ".gif"}:
        raise HTTPException(status_code=400, detail="صيغة الصورة غير مدعومة")
    fname = f"avatar_{user['id']}_{secrets.token_hex(6)}{ext}"
    dest = UPLOAD_DIR / fname
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="حجم الصورة يتجاوز 5 ميجابايت")
    dest.write_bytes(content)
    avatar_url = f"/uploads/{fname}"
    with get_db() as conn:
        conn.execute(
            "UPDATE users SET avatar_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
            (avatar_url, user["id"]),
        )
    return {"avatar_url": avatar_url}


@router.post("/join-building")
def join_additional_building(
    payload: JoinBuildingRequest, user: Dict[str, Any] = Depends(get_current_user)
):
    """انضمام مقدم خدمة أو ساكن إلى عمارة إضافية باستخدام كود الدعوة."""
    with get_db() as conn:
        building = conn.execute(
            "SELECT * FROM buildings WHERE UPPER(invite_code) = UPPER(?) AND is_active = 1;",
            (payload.invite_code.strip(),),
        ).fetchone()
        if not building:
            raise HTTPException(status_code=404, detail="كود العمارة غير صحيح")

        existing = conn.execute(
            "SELECT * FROM building_memberships WHERE building_id = ? AND user_id = ?;",
            (building["id"], user["id"]),
        ).fetchone()
        if existing:
            return {"message": "أنت مسجل بالفعل في هذه العمارة", "status": existing["status"]}

        role_in_b = "provider" if user["role"] == "provider" else "resident"
        # Providers joining additional buildings wait for building admin approval unless already verified
        m_status = "pending" if (role_in_b == "provider" and not user["is_verified"]) else "approved"

        conn.execute(
            """
            INSERT INTO building_memberships (building_id, user_id, role_in_building, apartment_number, floor_number, status)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                building["id"],
                user["id"],
                role_in_b,
                payload.apartment_number or user["profile"].get("apartment_number"),
                payload.floor_number or user["profile"].get("floor_number"),
                m_status,
            ),
        )
        return {
            "message": "تم تسجيل انضمامك للعمارة بنجاح" if m_status == "approved" else "تم إرسال طلب الانضمام وبانتظار موافقة مدير العمارة",
            "building": dict(building),
            "membership_status": m_status,
        }


@router.post("/favorites/{provider_id}")
def toggle_favorite_provider(
    provider_id: int, user: Dict[str, Any] = Depends(get_current_user)
):
    """إضافة أو إزالة مقدم خدمة من قائمة المفضلين لدى الساكن."""
    with get_db() as conn:
        favs = list(user["profile"].get("favorite_provider_ids", []))
        if provider_id in favs:
            favs.remove(provider_id)
            added = False
        else:
            favs.append(provider_id)
            added = True
        conn.execute(
            "UPDATE user_profiles SET favorite_provider_ids_json = ? WHERE user_id = ?;",
            (json.dumps(favs), user["id"]),
        )
        return {"favorite_provider_ids": favs, "added": added}
