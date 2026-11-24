import asyncio
import sqlite3
from typing import Any, Dict, List, Optional, Set
from fastapi import WebSocket


class RealtimeHub:
    """Manages WebSocket connections per user and per building for real-time updates."""

    def __init__(self) -> None:
        self.user_sockets: Dict[int, Set[WebSocket]] = {}
        self.building_sockets: Dict[int, Set[WebSocket]] = {}

    async def connect_user(self, user_id: int, ws: WebSocket) -> None:
        await ws.accept()
        self.user_sockets.setdefault(user_id, set()).add(ws)

    def disconnect_user(self, user_id: int, ws: WebSocket) -> None:
        sockets = self.user_sockets.get(user_id)
        if sockets and ws in sockets:
            sockets.remove(ws)

    async def connect_building(self, building_id: int, ws: WebSocket) -> None:
        await ws.accept()
        self.building_sockets.setdefault(building_id, set()).add(ws)

    def disconnect_building(self, building_id: int, ws: WebSocket) -> None:
        sockets = self.building_sockets.get(building_id)
        if sockets and ws in sockets:
            sockets.remove(ws)

    async def send_to_user(self, user_id: int, payload: Dict[str, Any]) -> None:
        for ws in list(self.user_sockets.get(user_id, set())):
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect_user(user_id, ws)

    async def send_to_building(self, building_id: int, payload: Dict[str, Any]) -> None:
        for ws in list(self.building_sockets.get(building_id, set())):
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect_building(building_id, ws)


hub = RealtimeHub()


def emit_ws_user(user_id: int, payload: Dict[str, Any]) -> None:
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(hub.send_to_user(user_id, payload))
    except RuntimeError:
        pass


def emit_ws_building(building_id: int, payload: Dict[str, Any]) -> None:
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(hub.send_to_building(building_id, payload))
    except RuntimeError:
        pass


def create_notification(
    conn: sqlite3.Connection,
    *,
    building_id: Optional[int],
    user_id: int,
    title: str,
    body: str,
    notif_type: str = "general",
    reference_type: Optional[str] = None,
    reference_id: Optional[int] = None,
    channel: str = "in_app",
) -> int:
    cur = conn.execute(
        """
        INSERT INTO notifications (building_id, user_id, title, body, notif_type, reference_type, reference_id, channel)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?);
        """,
        (building_id, user_id, title, body, notif_type, reference_type, reference_id, channel),
    )
    notif_id = cur.lastrowid
    emit_ws_user(
        user_id,
        {
            "event": "notification",
            "data": {
                "id": notif_id,
                "building_id": building_id,
                "title": title,
                "body": body,
                "notif_type": notif_type,
                "reference_type": reference_type,
                "reference_id": reference_id,
            },
        },
    )
    return int(notif_id)


def notify_building_providers(
    conn: sqlite3.Connection,
    building_id: int,
    title: str,
    body: str,
    notif_type: str,
    reference_type: str,
    reference_id: int,
) -> None:
    rows = conn.execute(
        """
        SELECT bm.user_id
        FROM building_memberships bm
        JOIN users u ON u.id = bm.user_id
        WHERE bm.building_id = ? AND bm.role_in_building = 'provider' AND bm.status = 'approved' AND u.is_suspended = 0;
        """,
        (building_id,),
    ).fetchall()
    for row in rows:
        create_notification(
            conn,
            building_id=building_id,
            user_id=row["user_id"],
            title=title,
            body=body,
            notif_type=notif_type,
            reference_type=reference_type,
            reference_id=reference_id,
        )


def notify_building_residents(
    conn: sqlite3.Connection,
    building_id: int,
    title: str,
    body: str,
    notif_type: str,
    reference_type: str,
    reference_id: int,
    exclude_user_id: Optional[int] = None,
) -> None:
    rows = conn.execute(
        """
        SELECT bm.user_id
        FROM building_memberships bm
        JOIN users u ON u.id = bm.user_id
        WHERE bm.building_id = ? AND bm.status = 'approved' AND u.is_suspended = 0;
        """,
        (building_id,),
    ).fetchall()
    for row in rows:
        if exclude_user_id and row["user_id"] == exclude_user_id:
            continue
        create_notification(
            conn,
            building_id=building_id,
            user_id=row["user_id"],
            title=title,
            body=body,
            notif_type=notif_type,
            reference_type=reference_type,
            reference_id=reference_id,
        )
