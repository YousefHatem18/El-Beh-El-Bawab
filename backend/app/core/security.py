import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional
from app.core.config import ACCESS_TOKEN_EXPIRE_SECONDS, SECRET_KEY


def hash_password(password: str, salt: Optional[str] = None) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    if not salt:
        salt = secrets.token_hex(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        120_000,
    ).hex()
    return f"pbkdf2_sha256${salt}${derived}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a PBKDF2-HMAC-SHA256 hash."""
    try:
        scheme, salt, expected = stored_hash.split("$", 2)
        if scheme != "pbkdf2_sha256":
            return False
        candidate = hash_password(password, salt=salt)
        return hmac.compare_digest(candidate, stored_hash)
    except Exception:
        return False


def create_access_token(
    data: Dict[str, Any], expires_in_seconds: int = ACCESS_TOKEN_EXPIRE_SECONDS
) -> str:
    """Create a signed HMAC-SHA256 bearer token."""
    payload = dict(data)
    payload["iat"] = int(time.time())
    payload["exp"] = int(time.time()) + expires_in_seconds
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64_payload = base64.urlsafe_b64encode(payload_bytes).decode("utf-8").rstrip("=")
    signature = hmac.new(
        SECRET_KEY.encode("utf-8"),
        b64_payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{b64_payload}.{signature}"


def verify_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Verify token signature and expiration."""
    try:
        parts = token.split(".")
        if len(parts) != 2:
            return None
        b64_payload, signature = parts
        expected_sig = hmac.new(
            SECRET_KEY.encode("utf-8"),
            b64_payload.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(signature, expected_sig):
            return None
        padding = "=" * (-len(b64_payload) % 4)
        payload_json = base64.urlsafe_b64decode(b64_payload + padding).decode("utf-8")
        payload = json.loads(payload_json)
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def generate_invite_code(prefix: str = "BLDG") -> str:
    """Generate a readable building join code like NILE-8492."""
    clean_prefix = "".join(ch for ch in prefix.upper() if ch.isalnum())[:6] or "BLDG"
    return f"{clean_prefix}-{secrets.randbelow(9000) + 1000}"


def generate_reset_token() -> str:
    """Generate a short-lived password reset token."""
    return secrets.token_urlsafe(24)
