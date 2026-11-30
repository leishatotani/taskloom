"""Who is making this request, and what are they allowed to do?

Every request carries a login token. `X-Workspace` says which company they are working in
(defaults to their first one). Access roles, lowest to highest: viewer < member < lead < admin.
The platform super admin is separate and only uses the /api/platform endpoints.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from fastapi import Depends, Header, HTTPException

from app.security import parse_token
from app.store import RANK, store


@dataclass
class Ctx:
    user: dict
    ws: dict
    role: str

    @property
    def ws_id(self) -> int:
        return self.ws["id"]

    @property
    def name(self) -> str:
        return self.user["name"]


def current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Please sign in.")
    uid = parse_token(authorization.split(" ", 1)[1].strip())
    user = store.get_user(uid) if uid else None
    if user is None:
        raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")
    return user


def ctx(user: dict = Depends(current_user), x_workspace: Optional[int] = Header(None)) -> Ctx:
    memberships = store.user_workspaces(user["id"])
    chosen = next((m for m in memberships if m["workspace_id"] == x_workspace), None) if x_workspace else None
    chosen = chosen or next((m for m in memberships if not m["suspended"]), None)
    if chosen is None:
        raise HTTPException(status_code=403, detail="You don't belong to any workspace yet.")
    if chosen["suspended"]:
        raise HTTPException(status_code=403, detail="This workspace has been suspended. Contact support.")
    return Ctx(user=user, ws=store.get_workspace(chosen["workspace_id"]), role=chosen["role"])


def need(min_role: str):
    """Dependency factory: require at least `min_role` in the current workspace."""
    def dep(c: Ctx = Depends(ctx)) -> Ctx:
        if RANK[c.role] < RANK[min_role]:
            raise HTTPException(status_code=403, detail=f"This needs the '{min_role}' role or higher; you are a {c.role}.")
        return c
    return dep


def need_super(user: dict = Depends(current_user)) -> dict:
    if not user["is_superadmin"]:
        raise HTTPException(status_code=403, detail="Platform administrators only.")
    return user
