import io
import os
import sys
import tempfile
from pathlib import Path

_TMP_DB = Path(tempfile.gettempdir()) / f"bawab_confirm_{os.getpid()}.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()
os.environ["DATABASE_PATH"] = str(_TMP_DB)

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.core.database import init_db  # noqa: E402
from app.routers import ai_assistant as router_mod  # noqa: E402

init_db()
client = TestClient(app)


def _login():
    res = client.post("/api/auth/login", json={"identifier": "01000000002", "password": "Pass@123"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _fake_turn(ready):
    def fake(*, message, history, current_draft, requested_language="auto"):
        return {
            "language": "ar",
            "category_slug": "gas_cylinder",
            "title": "تغيير أنبوبة",
            "description": "تغيير أنبوبة البوتاجاز",
            "urgency": "normal",
            "preferred_datetime": None,
            "estimated_budget": 0.0,
            "payment_method": "cash",
            "instructions": "",
            "dynamic_fields": {},
            "missing_fields": [] if ready else ["الموعد"],
            "ready_for_confirmation": ready,
            "reply": "جاهز للتأكيد" if ready else "محتاج الموعد",
            "provider": "test",
            "latency_ms": 1,
        }
    return fake


def test_is_confirm_message():
    f = router_mod.is_confirm_message
    assert f("أكد")
    assert f("اكّد يا عم")
    assert f("confirm")
    assert f("أيوه اكد الطلب")
    assert not f("عايز أنبوبة وأكد لي الموعد بعد الظهر لو سمحت بكرة")
    assert not f("تمام")


def test_confirm_publishes_only_when_ready(monkeypatch):
    hdrs = _login()
    monkeypatch.setattr(router_mod, "process_ai_assistant_turn", _fake_turn(ready=False))
    t1 = client.post("/api/ai/assistant/message", headers=hdrs, json={"message": "عايز أنبوبة", "building_id": 1}).json()
    sid = t1["session_id"]

    # not ready -> "أكد" must go to the AI, not publish
    t2 = client.post("/api/ai/assistant/message", headers=hdrs, json={"session_id": sid, "message": "أكد"}).json()
    assert not t2.get("published")

    monkeypatch.setattr(router_mod, "process_ai_assistant_turn", _fake_turn(ready=True))
    t3 = client.post("/api/ai/assistant/message", headers=hdrs, json={"session_id": sid, "message": "الساعة 5"}).json()
    assert t3["ready_for_confirmation"] is True

    t4 = client.post("/api/ai/assistant/message", headers=hdrs, json={"session_id": sid, "message": "أكد"}).json()
    assert t4["published"] is True
    assert t4["request"]["status"] == "published"

    # second "أكد" must not publish a duplicate
    t5 = client.post("/api/ai/assistant/message", headers=hdrs, json={"session_id": sid, "message": "أكد"}).json()
    assert not t5.get("published")


def test_transcribe_calls_groq_whisper(monkeypatch):
    hdrs = _login()
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    captured = {}

    class FakeResp:
        status_code = 200

        def raise_for_status(self):
            pass

        def json(self):
            return {"text": "أكد الطلب"}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, **kwargs):
            captured["url"] = url
            captured.update(kwargs)
            return FakeResp()

    monkeypatch.setattr(router_mod.httpx, "AsyncClient", FakeClient)
    res = client.post(
        "/api/ai/assistant/transcribe",
        headers=hdrs,
        files={"audio": ("voice.webm", io.BytesIO(b"fake-audio"), "audio/webm")},
    )
    assert res.status_code == 200, res.text
    assert res.json()["text"] == "أكد الطلب"
    assert captured["url"].endswith("/audio/transcriptions")
    assert captured["data"]["model"] == "whisper-large-v3"
    assert captured["data"]["language"] == "ar"


def test_transcribe_without_key(monkeypatch):
    hdrs = _login()
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    res = client.post(
        "/api/ai/assistant/transcribe",
        headers=hdrs,
        files={"audio": ("v.webm", io.BytesIO(b"x"), "audio/webm")},
    )
    assert res.status_code == 503
