"""Delegated staff capabilities. The existing administrator flag remains superuser authority."""
from fastapi import Depends, HTTPException
from app.security import get_current_user

ROLE_PERMISSIONS = {
    "RESIDENT": frozenset(),
    "MODERATOR": frozenset({"issues.manage", "posts.moderate", "notices.manage"}),
    "COORDINATOR": frozenset({"activities.manage", "missions.manage"}),
    "SUPPORT": frozenset({"support.manage"}),
    "ANALYST": frozenset({"analytics.read"}),
    "SHOP_MANAGER": frozenset({"shop.manage"}),
}
ALL_PERMISSIONS = frozenset().union(*ROLE_PERMISSIONS.values(), {"roles.manage", "operations.manage"})


def role_of(user):
    return "ADMIN" if user.is_admin else (getattr(user, "staff_role", None) or "RESIDENT")


def permissions_of(user):
    return ALL_PERMISSIONS if user.is_admin else ROLE_PERMISSIONS.get(role_of(user), frozenset())


def has_permission(user, permission):
    return bool(user and permission in permissions_of(user))


def require_permission(user, permission):
    if not has_permission(user, permission):
        raise HTTPException(403, "이 작업을 진행할 권한이 없습니다.")
    return user


def permission_dependency(permission):
    if permission not in ALL_PERMISSIONS:
        raise ValueError("Unknown permission")
    def check(user=Depends(get_current_user)):
        return require_permission(user, permission)
    return check
