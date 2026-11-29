from app.ai import assistant


def test_process_ai_assistant_turn_uses_n8n_basic_auth(monkeypatch):
    monkeypatch.setenv(
        "N8N_ASSISTANT_WEBHOOK_URL",
        "https://example.test/webhook/el-beh-ai-assistant",
    )
    monkeypatch.setenv("N8N_ASSISTANT_API_KEY", "test-secret")
    captured = {}

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"reply": "Connected"}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured.update(kwargs)
        return Response()

    monkeypatch.setattr(assistant.httpx, "post", fake_post)

    result = assistant.process_ai_assistant_turn(
        message="Test",
        history=[],
        current_draft={},
    )

    assert captured["url"] == "https://example.test/webhook/el-beh-ai-assistant"
    assert captured["auth"] == ("N8N_ASSISTANT_API_KEY", "test-secret")
    assert captured["headers"]["X-N8N-Assistant-Key"] == "test-secret"
    assert result["reply"] == "Connected"
