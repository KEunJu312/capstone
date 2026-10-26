"""Shared Bearer authentication and database-backed administrator checks."""
from fastapi import Depends, HTTPException
from app.models import User
from app.security import get_current_user


def get_current_admin(current_user: User = Depends(get_current_user)):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="관리자 권한이 없습니다.")
    return current_user
