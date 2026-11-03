from typing import Literal
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, RoleAudit
from app.permissions import permission_dependency, role_of, ROLE_PERMISSIONS

router = APIRouter(prefix="/admin/roles", tags=["Staff roles"])
admin_only = permission_dependency("roles.manage")


class RoleInput(BaseModel):
    role: Literal["RESIDENT", "MODERATOR", "COORDINATOR", "SUPPORT", "ANALYST", "SHOP_MANAGER"]


@router.get("")
def list_roles(page: int = Query(1, ge=1), db: Session = Depends(get_db), admin=Depends(admin_only)):
    rows = db.query(User).order_by(User.id).offset((page-1)*30).limit(30).all()
    return {"items": [{"id": u.id, "nickname": u.nickname, "role": role_of(u)} for u in rows],
            "total": db.query(User).count(), "roles": {k: sorted(v) for k, v in ROLE_PERMISSIONS.items()}}


@router.put("/{user_id}")
def change_role(user_id: int, data: RoleInput, db: Session = Depends(get_db), admin=Depends(admin_only)):
    user = db.query(User).filter_by(id=user_id).populate_existing().with_for_update().first()
    if user is None:
        raise HTTPException(404, "계정을 찾을 수 없습니다.")
    if user.is_admin:
        raise HTTPException(409, "최고 관리자 권한은 이 화면에서 변경할 수 없습니다.")
    previous = role_of(user)
    if previous != data.role:
        user.staff_role = data.role
        user.session_version += 1
        db.add(RoleAudit(actor_id=admin.id, target_id=user.id, previous_role=previous, new_role=data.role, created_at=datetime.utcnow()))
        db.commit()
    return {"role": role_of(user), "changed": previous != data.role,
        "message": "권한을 변경했습니다. 대상 계정은 다시 로그인해야 합니다." if previous != data.role else "기존 권한과 같습니다."}
