"""Simple, standard-library-first security helpers.

* Passwords are never stored: only a salted scrypt hash.
* Login = a signed token (payload + HMAC signature) that expires after 7 days.
* Secrets saved in settings (e.g. the Jira API token) are encrypted with a key derived from APP_SECRET.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from pathlib import Path
from typing import Optional

from cryptography.fernet import Fernet, InvalidToken

from app.config import BASE_DIR, settings

TOKEN_TTL_SECONDS = 7 * 24 * 3600


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _secret() -> bytes:
    """APP_SECRET if set; otherwise a random key created once and kept in backend/data/ (dev only)."""
    if settings.app_secret:
        return settings.app_secret.encode()
    path = Path(BASE_DIR) / "data" / ".secret"
    if os.environ.get("DATABASE_URL", "").startswith("sqlite://") and ":memory:" in os.environ["DATABASE_URL"]:
        return b"test-secret"
    if path.exists():
        return path.read_bytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    key = secrets.token_bytes(32)
    path.write_bytes(key)
    return key


# ---------------------------------------------------------------- passwords
def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${_b64(salt)}${_b64(dk)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
        dk = hashlib.scrypt(password.encode(), salt=_unb64(salt), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(dk, _unb64(digest))
    except Exception:
        return False


# ---------------------------------------------------------------- login tokens
def make_token(user_id: int, ttl: int = TOKEN_TTL_SECONDS) -> str:
    payload = _b64(json.dumps({"uid": user_id, "exp": int(time.time()) + ttl}).encode())
    sig = _b64(hmac.new(_secret(), payload.encode(), hashlib.sha256).digest())
    return f"{payload}.{sig}"


def parse_token(token: str) -> Optional[int]:
    try:
        payload, sig = token.split(".")
        good = _b64(hmac.new(_secret(), payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, good):
            return None
        data = json.loads(_unb64(payload))
        return int(data["uid"]) if data["exp"] > time.time() else None
    except Exception:
        return None


# ---------------------------------------------------------------- encrypted settings
def _fernet() -> Fernet:
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(_secret()).digest()))


def encrypt(text: str) -> str:
    return _fernet().encrypt(text.encode()).decode()


def decrypt(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        return ""
