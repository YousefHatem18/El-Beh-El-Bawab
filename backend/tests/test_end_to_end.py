import os
import sys
import tempfile
from pathlib import Path

# Use an isolated temporary database for each test run
_TMP_DB = Path(tempfile.gettempdir()) / f"bawab_test_{os.getpid()}.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()
os.environ["DATABASE_PATH"] = str(_TMP_DB)

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.core.database import init_db  # noqa: E402

init_db()
client = TestClient(app)


def login_as(identifier: str, password: str = "Pass@123") -> dict:
    res = client.post("/api/auth/login", json={"identifier": identifier, "password": password})
    assert res.status_code == 200, res.text
    data = res.json()
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]


def test_health_and_categories():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "online"

    cats = client.get("/api/requests/categories")
    assert cats.status_code == 200
    slugs = {c["slug"] for c in cats.json()}
    assert {"groceries", "pharmacy", "gas_cylinder", "plumbing", "car_wash"}.issubset(slugs)


def test_auth_signup_login_and_password_reset():
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "ياسر محمود",
            "phone": "01099887766",
            "email": "yasser@example.com",
            "password": "MySecret99",
            "role": "resident",
            "invite_code": "NILE-15",
            "apartment_number": "شقة 18",
            "floor_number": 6,
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["profile"]["apartment_number"] == "شقة 18"

    # Password reset flow
    req_reset = client.post("/api/auth/password-reset/request", json={"identifier": "yasser@example.com"})
    assert req_reset.status_code == 200
    reset_tok = req_reset.json()["demo_reset_token"]
    assert reset_tok

    conf_reset = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": reset_tok, "new_password": "NewPassword99"},
    )
    assert conf_reset.status_code == 200

    # Login with new password
    hdrs, _ = login_as("yasser@example.com", "NewPassword99")
    assert "Authorization" in hdrs


def test_multi_building_data_isolation():
    res_b1_hdrs, _ = login_as("01000000002")  # Building 1 (NILE-15)
    res_b2_hdrs, _ = login_as("01000000022")  # Building 2 (MAADI-20)
    prov_multi_hdrs, _ = login_as("01000000011")  # Hassan serves both buildings

    # Resident in Building 1 cannot read Building 2 requests or directory or announcements
    b2_reqs = client.get("/api/requests?building_id=2", headers=res_b1_hdrs)
    assert b2_reqs.status_code == 403

    b2_dir = client.get("/api/buildings/2/directory", headers=res_b1_hdrs)
    assert b2_dir.status_code == 403

    b2_ann = client.get("/api/buildings/2/announcements", headers=res_b1_hdrs)
    assert b2_ann.status_code == 403

    # Resident in Building 2 sees only Building 2
    my_b2 = client.get("/api/requests", headers=res_b2_hdrs)
    assert my_b2.status_code == 200
    assert all(r["building_id"] == 2 for r in my_b2.json())

    # Multi-building provider sees requests from BOTH Building 1 and Building 2
    prov_reqs = client.get("/api/requests", headers=prov_multi_hdrs)
    assert prov_reqs.status_code == 200
    b_ids = {r["building_id"] for r in prov_reqs.json()}
    assert {1, 2}.issubset(b_ids)


def test_ai_assistant_clarification_and_explicit_confirmation():
    res_hdrs, _ = login_as("01000000002")

    # Turn 1: Incomplete Egyptian Arabic gas cylinder request
    t1 = client.post(
        "/api/ai/assistant/message",
        headers=res_hdrs,
        json={"message": "يا عم أنا محتاج حد يغيرلي أنبوبة البوتاجاز النهارده.", "building_id": 1},
    )
    assert t1.status_code == 200, t1.text
    d1 = t1.json()
    assert d1["extracted_request"]["category_slug"] == "gas_cylinder"
    assert d1["needs_clarification"] is True
    assert len(d1["missing_fields"]) >= 1

    # Attempting to publish without confirmed=True must fail
    bad_pub = client.post(
        "/api/ai/assistant/publish",
        headers=res_hdrs,
        json={
            "session_id": d1["session_id"],
            "confirmed": False,
            "category_slug": "gas_cylinder",
            "title": "تغيير أنبوبة",
            "description": "تغيير أنبوبة",
        },
    )
    assert bad_pub.status_code == 400

    # Turn 2: Answer follow-up questions
    t2 = client.post(
        "/api/ai/assistant/message",
        headers=res_hdrs,
        json={
            "session_id": d1["session_id"],
            "building_id": 1,
            "message": "أيوة عندي أنبوبة فاضية للتبديل ومحتاج فحص المنظم والجلدة النهارده الساعة ٥ مساءً",
        },
    )
    assert t2.status_code == 200
    d2 = t2.json()
    assert d2["ready_for_confirmation"] is True

    # Publish with confirmed=True
    pub = client.post(
        "/api/ai/assistant/publish",
        headers=res_hdrs,
        json={
            "session_id": d1["session_id"],
            "building_id": 1,
            "confirmed": True,
            "category_slug": d2["extracted_request"]["category_slug"],
            "title": d2["extracted_request"]["title"],
            "description": d2["extracted_request"]["description"],
            "dynamic_fields": d2["extracted_request"]["dynamic_fields"],
            "urgency": "urgent",
            "payment_method": "cash",
        },
    )
    assert pub.status_code == 201, pub.text
    assert pub.json()["status"] == "published"


def test_full_marketplace_lifecycle_wallet_chat_and_reviews():
    res_hdrs, res_user = login_as("01000000002")
    prov1_hdrs, prov1_user = login_as("01000000001")
    prov2_hdrs, prov2_user = login_as("01000000011")

    # 1. Resident creates groceries request
    cr = client.post(
        "/api/requests",
        headers=res_hdrs,
        json={
            "building_id": 1,
            "category_slug": "groceries",
            "title": "طلبات السوبرماركت اليومية",
            "description": "٢ لتر لبن + كرتونة بيض + ١٠ عيش بلدي",
            "dynamic_fields": {"products_list": "٢ لبن + كرتونة بيض + ١٠ عيش"},
            "urgency": "urgent",
            "estimated_budget": 250,
            "payment_method": "instapay",
        },
    )
    assert cr.status_code == 201
    req_id = cr.json()["id"]

    # 2. Viewing request as provider does NOT assign it
    view_r = client.get(f"/api/requests/{req_id}", headers=prov1_hdrs)
    assert view_r.status_code == 200
    assert view_r.json()["assigned_provider_id"] is None
    assert "resident_phone" not in view_r.json()  # Privacy check!

    # 3. Both providers submit offers
    off1 = client.post(
        f"/api/requests/{req_id}/offers",
        headers=prov1_hdrs,
        json={"service_fee": 35, "estimated_items_cost": 210, "estimated_arrival_minutes": 20, "notes": "متاح حالاً"},
    )
    assert off1.status_code == 201
    off1_id = off1.json()["id"]

    off2 = client.post(
        f"/api/requests/{req_id}/offers",
        headers=prov2_hdrs,
        json={"service_fee": 50, "estimated_items_cost": 215, "estimated_arrival_minutes": 30},
    )
    assert off2.status_code == 201

    # 4. Resident cannot review before completion
    early_rev = client.post(
        "/api/reviews",
        headers=res_hdrs,
        json={"request_id": req_id, "rating": 5, "comment": "ممتاز"},
    )
    assert early_rev.status_code == 400

    # 5. Resident counters then accepts offer 1
    cnt = client.post(
        f"/api/requests/{req_id}/offers/{off1_id}/action",
        headers=res_hdrs,
        json={"action": "counter", "counter_offer_price": 30, "note": "ممكن ٣٠ ج.م خدمة؟"},
    )
    assert cnt.status_code == 200

    acc = client.post(
        f"/api/requests/{req_id}/offers/{off1_id}/action",
        headers=res_hdrs,
        json={"action": "accept"},
    )
    assert acc.status_code == 200
    assert acc.json()["status"] == "provider_assigned"

    # 6. Chat works between assigned provider and resident
    convs = client.get("/api/chat/conversations", headers=res_hdrs).json()
    target_conv = next(c for c in convs if c["request_id"] == req_id)
    msg = client.post(
        "/api/chat/messages",
        headers=res_hdrs,
        json={"conversation_id": target_conv["id"], "content": "من فضلك هات الفاتورة معاك"},
    )
    assert msg.status_code == 201

    # 7. Provider progresses lifecycle
    for st in ("provider_on_the_way", "in_progress", "completed_by_provider"):
        tr = client.patch(f"/api/requests/{req_id}/status", headers=prov1_hdrs, json={"status": st})
        assert tr.status_code == 200
        assert tr.json()["status"] == st

    # 8. Provider submits final bill; resident confirms payment; provider verifies
    bill = client.post(
        f"/api/wallet/requests/{req_id}/submit-bill",
        headers=prov1_hdrs,
        json={"items_cost": 215.0, "service_fee": 30.0, "tip_amount": 0.0},
    )
    assert bill.status_code == 200
    assert bill.json()["status"] == "awaiting_resident_confirm"

    conf_pay = client.post(
        f"/api/wallet/requests/{req_id}/confirm-payment",
        headers=res_hdrs,
        json={"payment_method": "instapay", "tip_amount": 15.0, "instapay_reference": "INSTA-771122"},
    )
    assert conf_pay.status_code == 200
    pay_id = conf_pay.json()["id"]
    assert conf_pay.json()["status"] == "awaiting_verification"

    ver = client.post(
        f"/api/wallet/payments/{pay_id}/verify",
        headers=prov1_hdrs,
        json={"verified": True},
    )
    assert ver.status_code == 200
    assert ver.json()["status"] == "verified_paid"

    # 9. Resident confirms service completion, then reviews
    done = client.patch(
        f"/api/requests/{req_id}/status",
        headers=res_hdrs,
        json={"status": "confirmed_by_resident"},
    )
    assert done.status_code == 200

    rev = client.post(
        "/api/reviews",
        headers=res_hdrs,
        json={"request_id": req_id, "rating": 5, "comment": "أمين وسريع جداً"},
    )
    assert rev.status_code == 201


def test_admin_permissions_and_super_admin_controls():
    res_hdrs, _ = login_as("01000000002")
    b_adm_hdrs, _ = login_as("01000000099")
    s_adm_hdrs, _ = login_as("01000000000")

    # Resident cannot access super admin or building admin endpoints
    assert client.get("/api/admin/overview", headers=res_hdrs).status_code == 403
    assert client.get("/api/admin/building/1/stats", headers=res_hdrs).status_code == 403

    # Building admin cannot access super admin platform overview
    assert client.get("/api/admin/overview", headers=b_adm_hdrs).status_code == 403
    assert client.get("/api/admin/building/1/stats", headers=b_adm_hdrs).status_code == 200
    # Building admin of Building 1 cannot access Building 2 stats
    assert client.get("/api/admin/building/2/stats", headers=b_adm_hdrs).status_code == 403

    # Super admin can view overview and create a new building
    ov = client.get("/api/admin/overview", headers=s_adm_hdrs)
    assert ov.status_code == 200
    assert ov.json()["total_buildings"] >= 2

    new_b = client.post(
        "/api/admin/buildings",
        headers=s_adm_hdrs,
        json={"name": "برج الزمالك", "address": "شارع ٢٦ يوليو", "city": "القاهرة", "invite_code": "ZAM-99"},
    )
    assert new_b.status_code == 201
    assert new_b.json()["invite_code"] == "ZAM-99"


if __name__ == "__main__":
    tests = [
        test_health_and_categories,
        test_auth_signup_login_and_password_reset,
        test_multi_building_data_isolation,
        test_ai_assistant_clarification_and_explicit_confirmation,
        test_full_marketplace_lifecycle_wallet_chat_and_reviews,
        test_admin_permissions_and_super_admin_controls,
    ]
    for fn in tests:
        fn()
        print(f"PASS: {fn.__name__}")
    print(f"\nALL {len(tests)} END-TO-END TESTS PASSED!")

