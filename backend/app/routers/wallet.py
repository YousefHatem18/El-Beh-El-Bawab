from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.core.database import get_db
from app.core.deps import assert_user_in_building, get_current_user, resolve_building_id
from app.schemas.models import (
    ConfirmPaymentRequest,
    ManualTransactionCreate,
    SubmitBillRequest,
    VerifyPaymentRequest,
)
from app.services.realtime import create_notification

router = APIRouter(prefix="/api/wallet", tags=["Wallet & Financial Management"])


@router.get("/summary")
def get_wallet_summary(
    building_id: Optional[int] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """ملخص مالي شامل للساكن أو مقدم الخدمة أو العمارة."""
    with get_db() as conn:
        b_id = resolve_building_id(conn, user, building_id)

        if user["role"] == "provider":
            earnings = conn.execute(
                """
                SELECT
                    COALESCE(SUM(service_fee), 0) AS total_service_fees,
                    COALESCE(SUM(tip_amount), 0) AS total_tips,
                    COALESCE(SUM(items_cost), 0) AS total_shopping_reimbursed,
                    COALESCE(SUM(total_amount), 0) AS total_collected
                FROM payments
                WHERE provider_id = ? AND building_id = ? AND status = 'verified_paid';
                """,
                (user["id"], b_id),
            ).fetchone()
            outstanding = conn.execute(
                """
                SELECT COALESCE(SUM(total_amount), 0) AS pending_amount
                FROM payments
                WHERE provider_id = ? AND building_id = ? AND status IN ('pending_bill', 'awaiting_resident_confirm', 'awaiting_verification');
                """,
                (user["id"], b_id),
            ).fetchone()["pending_amount"]
            return {
                "building_id": b_id,
                "role": "provider",
                "total_service_fees": round(earnings["total_service_fees"], 2),
                "total_tips": round(earnings["total_tips"], 2),
                "total_shopping_reimbursed": round(earnings["total_shopping_reimbursed"], 2),
                "total_verified_earnings": round(earnings["total_service_fees"] + earnings["total_tips"], 2),
                "outstanding_receivables": round(outstanding, 2),
            }

        # Resident or Admin summary
        spent = conn.execute(
            """
            SELECT
                COALESCE(SUM(items_cost), 0) AS total_shopping,
                COALESCE(SUM(service_fee), 0) AS total_service_fees,
                COALESCE(SUM(tip_amount), 0) AS total_tips,
                COALESCE(SUM(total_amount), 0) AS total_paid
            FROM payments
            WHERE resident_id = ? AND building_id = ? AND status = 'verified_paid';
            """,
            (user["id"], b_id),
        ).fetchone()
        pending_due = conn.execute(
            """
            SELECT COALESCE(SUM(total_amount), 0) AS due
            FROM payments
            WHERE resident_id = ? AND building_id = ? AND status IN ('awaiting_resident_confirm', 'awaiting_verification');
            """,
            (user["id"], b_id),
        ).fetchone()["due"]
        refunds = conn.execute(
            """
            SELECT COALESCE(SUM(amount), 0) AS total_refunds
            FROM financial_transactions
            WHERE user_id = ? AND building_id = ? AND tx_type = 'refund' AND status = 'completed';
            """,
            (user["id"], b_id),
        ).fetchone()["total_refunds"]

        topups = conn.execute(
            "SELECT COALESCE(SUM(amount), 0) AS t FROM financial_transactions WHERE user_id = ? AND building_id = ? AND tx_type = 'wallet_topup' AND status = 'completed';",
            (user["id"], b_id),
        ).fetchone()["t"]
        wallet_debits = conn.execute(
            "SELECT COALESCE(SUM(total_amount), 0) AS d FROM payments WHERE resident_id = ? AND building_id = ? AND payment_method = 'wallet' AND status = 'verified_paid';",
            (user["id"], b_id),
        ).fetchone()["d"]

        return {
            "building_id": b_id,
            "role": user["role"],
            "wallet_balance": round(max(0.0, topups - wallet_debits), 2),
            "total_shopping_expenses": round(spent["total_shopping"], 2),
            "total_service_fees": round(spent["total_service_fees"], 2),
            "total_tips": round(spent["total_tips"], 2),
            "total_verified_paid": round(spent["total_paid"], 2),
            "outstanding_due": round(pending_due, 2),
            "total_refunds": round(refunds, 2),
        }


@router.get("/payments")
def list_payments(
    building_id: Optional[int] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """سجل الفواتير والمدفوعات المرتبطة بالطلبات."""
    with get_db() as conn:
        b_id = resolve_building_id(conn, user, building_id)
        sql = """
            SELECT p.*, sr.title AS request_title, sr.category_slug,
                   res.full_name AS resident_name, prov.full_name AS provider_name
            FROM payments p
            JOIN service_requests sr ON sr.id = p.request_id
            JOIN users res ON res.id = p.resident_id
            JOIN users prov ON prov.id = p.provider_id
            WHERE p.building_id = ?
        """
        params = [b_id]
        if user["role"] == "resident":
            sql += " AND p.resident_id = ?"
            params.append(user["id"])
        elif user["role"] == "provider":
            sql += " AND p.provider_id = ?"
            params.append(user["id"])
        sql += " ORDER BY p.updated_at DESC, p.id DESC;"
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.get("/transactions")
def list_transactions(
    building_id: Optional[int] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """دفتر الحركات المالية المفصل (أجرة خدمة، مشتريات، إكراميات، مرتجعات)."""
    with get_db() as conn:
        b_id = resolve_building_id(conn, user, building_id)
        sql = """
            SELECT ft.*, u.full_name AS user_name
            FROM financial_transactions ft
            JOIN users u ON u.id = ft.user_id
            WHERE ft.building_id = ?
        """
        params = [b_id]
        if user["role"] in ("resident", "provider"):
            sql += " AND ft.user_id = ?"
            params.append(user["id"])
        sql += " ORDER BY ft.created_at DESC, ft.id DESC;"
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.post("/requests/{request_id}/submit-bill")
def submit_final_bill(
    request_id: int,
    payload: SubmitBillRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تسجيل الفاتورة النهائية وإيصال المشتريات من مقدم الخدمة (مع فصل تكلفة المشتريات عن أجرة الخدمة)."""
    with get_db() as conn:
        req = conn.execute("SELECT * FROM service_requests WHERE id = ?;", (request_id,)).fetchone()
        if not req:
            raise HTTPException(status_code=404, detail="الطلب غير موجود")
        assert_user_in_building(conn, user, req["building_id"])
        if req["assigned_provider_id"] != user["id"] and user["role"] != "super_admin":
            raise HTTPException(status_code=403, detail="فقط مقدم الخدمة المعين يمكنه تسجيل الفاتورة")

        total = round(payload.items_cost + payload.service_fee + payload.tip_amount, 2)
        existing = conn.execute("SELECT * FROM payments WHERE request_id = ?;", (request_id,)).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE payments
                SET items_cost = ?, service_fee = ?, tip_amount = ?, total_amount = ?,
                    receipt_url = ?, provider_submitted_bill = 1, status = 'awaiting_resident_confirm',
                    updated_at = CURRENT_TIMESTAMP
                WHERE request_id = ?;
                """,
                (payload.items_cost, payload.service_fee, payload.tip_amount, total, payload.receipt_url, request_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO payments (
                    building_id, request_id, resident_id, provider_id, items_cost, service_fee,
                    tip_amount, total_amount, payment_method, receipt_url, provider_submitted_bill, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'awaiting_resident_confirm');
                """,
                (
                    req["building_id"],
                    request_id,
                    req["resident_id"],
                    user["id"],
                    payload.items_cost,
                    payload.service_fee,
                    payload.tip_amount,
                    total,
                    req["payment_method"],
                    payload.receipt_url,
                ),
            )

        create_notification(
            conn,
            building_id=req["building_id"],
            user_id=req["resident_id"],
            title="فاتورة الطلب جاهزة للمراجعة 🧾",
            body=f"سجل {user['full_name']} الفاتورة النهائية ({total} ج.م: مشتريات {payload.items_cost} + خدمة {payload.service_fee})",
            notif_type="bill_submitted",
            reference_type="service_request",
            reference_id=request_id,
        )
        return dict(conn.execute("SELECT * FROM payments WHERE request_id = ?;", (request_id,)).fetchone())


@router.post("/requests/{request_id}/confirm-payment")
def resident_confirm_payment(
    request_id: int,
    payload: ConfirmPaymentRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """موافقة الساكن على الفاتورة وتسجيل وسيلة الدفع (كاش / إنستا باي / محفظة) بانتظار التحقق."""
    with get_db() as conn:
        pay = conn.execute("SELECT * FROM payments WHERE request_id = ?;", (request_id,)).fetchone()
        if not pay:
            raise HTTPException(status_code=404, detail="لا توجد فاتورة مسجلة لهذا الطلب")
        if pay["resident_id"] != user["id"] and user["role"] != "super_admin":
            raise HTTPException(status_code=403, detail="فقط الساكن صاحب الطلب يمكنه تأكيد الفاتورة")
        if pay["status"] == "verified_paid":
            raise HTTPException(status_code=400, detail="تم التحقق من سداد هذه الفاتورة مسبقاً")

        tip = payload.tip_amount if payload.tip_amount is not None else pay["tip_amount"]
        total = round(pay["items_cost"] + pay["service_fee"] + tip, 2)

        if payload.payment_method == "instapay" and not payload.instapay_reference.strip():
            raise HTTPException(
                status_code=400,
                detail="يرجى إدخال رقم مرجع التحويل لإنستا باي (InstaPay Reference) للتحقق",
            )

        conn.execute(
            """
            UPDATE payments
            SET tip_amount = ?, total_amount = ?, payment_method = ?,
                instapay_reference = ?, resident_confirmed_bill = 1,
                status = 'awaiting_verification', updated_at = CURRENT_TIMESTAMP
            WHERE request_id = ?;
            """,
            (tip, total, payload.payment_method, payload.instapay_reference.strip(), request_id),
        )

        create_notification(
            conn,
            building_id=pay["building_id"],
            user_id=pay["provider_id"],
            title="أكد الساكن الفاتورة والدفع 💳",
            body=f"بانتظار تأكيد استلام {total} ج.م ({payload.payment_method})",
            notif_type="payment_awaiting_verification",
            reference_type="service_request",
            reference_id=request_id,
        )
        return dict(conn.execute("SELECT * FROM payments WHERE request_id = ?;", (request_id,)).fetchone())


@router.post("/payments/{payment_id}/verify")
def verify_payment(
    payment_id: int,
    payload: VerifyPaymentRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """التحقق الفعلي من استلام الدفع قبل اعتماده كمكتمل وتسجيل القيود المالية."""
    with get_db() as conn:
        pay = conn.execute("SELECT * FROM payments WHERE id = ?;", (payment_id,)).fetchone()
        if not pay:
            raise HTTPException(status_code=404, detail="السجل المالي غير موجود")
        assert_user_in_building(conn, user, pay["building_id"])

        can_verify = (
            user["role"] in ("super_admin", "building_admin")
            or pay["provider_id"] == user["id"]
        )
        if not can_verify:
            raise HTTPException(status_code=403, detail="غير مصرح لك بتأكيد استلام الدفع")
        if not pay["resident_confirmed_bill"]:
            raise HTTPException(status_code=400, detail="لا يمكن التحقق قبل مراجعة وموافقة الساكن على الفاتورة")
        if pay["status"] == "verified_paid":
            return dict(pay)

        if not payload.verified:
            conn.execute(
                "UPDATE payments SET status = 'disputed', updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
                (payment_id,),
            )
            return dict(conn.execute("SELECT * FROM payments WHERE id = ?;", (payment_id,)).fetchone())

        conn.execute(
            """
            UPDATE payments
            SET status = 'verified_paid', verified_by = ?, verified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
            """,
            (user["id"], payment_id),
        )

        # Record itemized financial transactions (avoid duplicates)
        existing_tx = conn.execute(
            "SELECT COUNT(*) AS c FROM financial_transactions WHERE payment_id = ?;", (payment_id,)
        ).fetchone()["c"]
        if existing_tx == 0:
            if pay["items_cost"] > 0:
                conn.execute(
                    """
                    INSERT INTO financial_transactions (building_id, user_id, payment_id, request_id, tx_type, direction, amount, payment_method, status, description)
                    VALUES (?, ?, ?, ?, 'shopping_expense', 'credit', ?, ?, 'completed', ?);
                    """,
                    (pay["building_id"], pay["provider_id"], payment_id, pay["request_id"], pay["items_cost"], pay["payment_method"], f"استرداد تكلفة مشتريات طلب #{pay['request_id']}"),
                )
            if pay["service_fee"] > 0:
                conn.execute(
                    """
                    INSERT INTO financial_transactions (building_id, user_id, payment_id, request_id, tx_type, direction, amount, payment_method, status, description)
                    VALUES (?, ?, ?, ?, 'service_fee', 'credit', ?, ?, 'completed', ?);
                    """,
                    (pay["building_id"], pay["provider_id"], payment_id, pay["request_id"], pay["service_fee"], pay["payment_method"], f"أجرة خدمة طلب #{pay['request_id']}"),
                )
            if pay["tip_amount"] > 0:
                conn.execute(
                    """
                    INSERT INTO financial_transactions (building_id, user_id, payment_id, request_id, tx_type, direction, amount, payment_method, status, description)
                    VALUES (?, ?, ?, ?, 'tip', 'credit', ?, ?, 'completed', ?);
                    """,
                    (pay["building_id"], pay["provider_id"], payment_id, pay["request_id"], pay["tip_amount"], pay["payment_method"], f"إكرامية طلب #{pay['request_id']}"),
                )

        create_notification(
            conn,
            building_id=pay["building_id"],
            user_id=pay["resident_id"],
            title="تم تأكيد وتوثيق الدفع ✅",
            body=f"تم اعتماد سداد فاتورة طلب #{pay['request_id']} بمبلغ {pay['total_amount']} ج.م",
            notif_type="payment_verified",
            reference_type="service_request",
            reference_id=pay["request_id"],
        )
        return dict(conn.execute("SELECT * FROM payments WHERE id = ?;", (payment_id,)).fetchone())


@router.post("/transactions", status_code=status.HTTP_201_CREATED)
def create_manual_transaction(
    payload: ManualTransactionCreate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """تسجيل شحن محفظة أو دفع صيانة عمارة أو معاملة يدوية."""
    with get_db() as conn:
        b_id = resolve_building_id(conn, user, payload.building_id)
        cur = conn.execute(
            """
            INSERT INTO financial_transactions (building_id, user_id, tx_type, direction, amount, payment_method, status, description)
            VALUES (?, ?, ?, ?, ?, ?, 'completed', ?);
            """,
            (
                b_id,
                user["id"],
                payload.tx_type,
                "credit" if payload.tx_type in ("wallet_topup", "refund") else "debit",
                payload.amount,
                payload.payment_method,
                payload.description.strip(),
            ),
        )
        return dict(
            conn.execute("SELECT * FROM financial_transactions WHERE id = ?;", (cur.lastrowid,)).fetchone()
        )
