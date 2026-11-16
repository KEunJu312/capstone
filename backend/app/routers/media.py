from app.permissions import has_permission
"""Public post/profile images and owner/admin-only certification images."""
import re
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import MissionVerification, VolunteerCertification, User
from app.security import get_optional_user

router = APIRouter()


@router.get("/uploads/{name:path}")
def get_image(name: str, db: Session = Depends(get_db), viewer: User | None = Depends(get_optional_user)):
    public = re.fullmatch(r"(?:post|profile)_[a-f0-9]{32}\.(?:jpg|png)", name)
    if not public:
        if not re.fullmatch(r"(?:(?:missions/)?[a-f0-9-]{32,36}\.(?:jpg|png|webp)|reports/[a-f0-9-]{32,36}\.(?:pdf|docx|hwp|hwpx))", name):
            raise HTTPException(404, "이미지를 찾을 수 없습니다.")
        if viewer is None:
            raise HTTPException(401, "로그인이 필요합니다.")
        url = "/uploads/" + name
        query = (db.query(MissionVerification).filter(MissionVerification.photo_url == url)
                 if name.startswith("missions/") else
                 db.query(VolunteerCertification).filter(VolunteerCertification.image_url == url))
        if not has_permission(viewer, "missions.manage" if name.startswith("missions/") else "activities.manage"):
            query = query.filter_by(user_id=viewer.id)
        if query.first() is None:
            raise HTTPException(404, "이미지를 찾을 수 없습니다.")
    root = Path("uploads").resolve()
    path = (root / name).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise HTTPException(404, "이미지를 찾을 수 없습니다.")
    return FileResponse(path, filename=f"활동보고서{path.suffix}" if name.startswith("reports/") else None,
                        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
