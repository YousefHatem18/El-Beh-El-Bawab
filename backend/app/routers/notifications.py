from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import verify_access_token
from app.services.realtime import hub

router = APIRouter(prefix="/api/notifications", tags=["Notifications & WebSockets"])


@router.get("")
def list_my_notifications(
    limit: int = Query(default=40, ge=1, le=100),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """جلب إشعارات المستخدم الحالي وعدد غير المقروء."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?;",
            (user["id"], limit),
        ).fetchall()
        unread = conn.execute(
            "SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0;",
            (user["id"],),
        ).fetchone()["c"]
        return {"unread_count": unread, "items": [dict(r) for r in rows]}


@router.patch("/{notification_id}/read")
def mark_read(notification_id: int, user: Dict[str, Any] = Depends(get_current_user)):
    with get_db() as conn:
        row = conn.execute(
            "SELECT user_id FROM notifications WHERE id = ?;", (notification_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="الإشعار غير موجود")
        if row["user_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="غير مصرح")
        conn.execute("UPDATE notifications SET is_read = 1 WHERE id = ?;", (notification_id,))
        return {"ok": True, "id": notification_id}


@router.post("/read-all")
def mark_all_read(user: Dict[str, Any] = Depends(get_current_user)):
    with get_db() as conn:
        conn.execute("UPDATE notifications SET is_read = 1 WHERE user_id = ?;", (user["id"],))
        return {"ok": True}


@router.websocket("/ws")
async def user_websocket(websocket: WebSocket, token: str = Query(default="")):
    """اتصال لحظي للمستخدم (إشعارات، رسائل، عروض، تحديثات طلبات)."""
    claims = verify_access_token(token) if token else None
    if not claims:
        await websocket.close(code=4001)
        return
    user_id = int(claims["sub"])
    await hub.connect_user(user_id, websocket)
    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        hub.disconnect_user(user_id, websocket)
