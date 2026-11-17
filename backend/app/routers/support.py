from app.permissions import has_permission, permission_dependency
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_admin
from app.models import Notification, PlatformNotice, SupportReply, SupportTicket, User
from app.security import get_current_user
from app.services.service_guide import Selection

router = APIRouter(prefix="/support", tags=["Support"])


class GuideInput(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    history: list[str] = Field(default_factory=list, max_length=3)
    context: Selection | None = None

    @field_validator("question", "history")
    @classmethod
    def clean_guide_text(cls, value):
        from app.schemas import PlainTextInput
        rows = value if isinstance(value, list) else [value]
        if any(not text.strip() or len(text) > 500 for text in rows):
            raise ValueError("질문은 1~500자로 입력해 주세요.")
        cleaned = [PlainTextInput.plain_text(text) for text in rows]
        return cleaned if isinstance(value, list) else cleaned[0]


@router.post("/assistant")
def service_assistant(data: GuideInput, request: Request, db: Session = Depends(get_db)):
    from app.security_windows import consume_budget
    from app.services import gemini_transport, proposal_assistant, service_guide
    config = proposal_assistant.configuration()
    if not config:
        raise HTTPException(503, "AI 이용 안내를 잠시 사용할 수 없습니다. 위의 이용 방법 버튼을 선택해 주세요.")
    consume_budget(db, "service-help-ip", request.client.host if request.client else "unknown", 12, 3600)
    try:
        return service_guide.answer(data.question, data.history, config,
            before_attempt=lambda: consume_budget(db, "proposal-ai-global", "generation", 100, 86400), previous=data.context)
    except (gemini_transport.Unavailable, ValueError, TypeError, KeyError):
        raise HTTPException(503, "AI 응답을 받지 못했습니다. 질문은 유지됩니다. 잠시 후 다시 시도하거나 이용 방법 버튼을 선택해 주세요.",
                            headers={"Retry-After": "10"}) from None


class TextInput(BaseModel):
    content: str = Field(min_length=1, max_length=10000)

    @field_validator("content", "title", check_fields=False)
    @classmethod
    def text_not_blank(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("내용을 입력해 주세요.")
        return value


class NoticeInput(TextInput):
    title: str = Field(min_length=1, max_length=200)
    pinned: bool = False


class TicketInput(TextInput):
    category: Literal["ACCOUNT", "POSTS", "ACTIVITY", "POINTS", "COUPON", "LOCATION", "BUG", "OTHER"]
    title: str = Field(min_length=1, max_length=200)


def notice_data(row):
    return {"id": row.id, "title": row.title, "content": row.content, "pinned": row.pinned,
            "created_at": row.created_at.replace(tzinfo=timezone.utc),
            "updated_at": row.updated_at.replace(tzinfo=timezone.utc)}


def ticket_data(row, db, admin=False):
    data = {"id": row.id, "category": row.category, "title": row.title, "content": row.content,
        "status": row.status, "created_at": row.created_at.replace(tzinfo=timezone.utc),
        "updated_at": row.updated_at.replace(tzinfo=timezone.utc),
        "unread": row.status == "ANSWERED" and (row.user_read_at is None or row.user_read_at < row.updated_at)}
    if admin:
        owner = db.get(User, row.user_id)
        data["nickname"] = owner.nickname if owner and owner.nickname else "동네 이웃"
    return data


def owned_ticket(ticket_id, db, user):
    row = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).with_for_update().first()
    if not row or (row.user_id != user.id and not has_permission(user, "support.manage")):
        raise HTTPException(404, "문의를 찾을 수 없습니다.")
    return row


@router.get("/notices")
def notices(db: Session = Depends(get_db)):
    rows = db.query(PlatformNotice).order_by(PlatformNotice.pinned.desc(), PlatformNotice.created_at.desc()).limit(100).all()
    return [notice_data(row) for row in rows]


@router.post("/admin/notices")
def create_notice(payload: NoticeInput, db: Session = Depends(get_db), admin: User = Depends(permission_dependency("notices.manage"))):
    row = PlatformNotice(**payload.model_dump(), author_id=admin.id)
    db.add(row); db.commit(); db.refresh(row)
    return notice_data(row)


@router.put("/admin/notices/{notice_id}")
def update_notice(notice_id: int, payload: NoticeInput, db: Session = Depends(get_db), admin: User = Depends(permission_dependency("notices.manage"))):
    row = db.get(PlatformNotice, notice_id)
    if not row:
        raise HTTPException(404, "공지사항을 찾을 수 없습니다.")
    row.title, row.content, row.pinned = payload.title, payload.content, payload.pinned
    row.updated_at = datetime.utcnow()
    db.commit()
    return notice_data(row)


@router.delete("/admin/notices/{notice_id}")
def delete_notice(notice_id: int, db: Session = Depends(get_db), admin: User = Depends(permission_dependency("notices.manage"))):
    row = db.get(PlatformNotice, notice_id)
    if not row:
        raise HTTPException(404, "공지사항을 찾을 수 없습니다.")
    db.delete(row); db.commit()
    return {"message": "공지사항을 삭제했습니다."}


@router.get("/tickets")
def my_tickets(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(SupportTicket).filter(SupportTicket.user_id == user.id).order_by(SupportTicket.updated_at.desc()).limit(100).all()
    return [ticket_data(row, db) for row in rows]


@router.post("/tickets")
def create_ticket(payload: TicketInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.query(User.id).filter(User.id == user.id).with_for_update().one()
    if db.query(SupportTicket).filter(SupportTicket.user_id == user.id, SupportTicket.created_at > datetime.utcnow() - timedelta(days=1)).count() >= 10:
        raise HTTPException(429, "문의는 하루에 10건까지 등록할 수 있습니다.")
    row = SupportTicket(**payload.model_dump(), user_id=user.id)
    db.add(row); db.commit(); db.refresh(row)
    return ticket_data(row, db)


@router.get("/tickets/{ticket_id}")
def ticket_detail(ticket_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = owned_ticket(ticket_id, db, user)
    if user.id == row.user_id:
        row.user_read_at = datetime.utcnow()
    elif row.status == "OPEN":
        row.status = "REVIEWING"
    db.commit()
    data = ticket_data(row, db, has_permission(user, "support.manage"))
    replies = db.query(SupportReply).filter(SupportReply.ticket_id == row.id).order_by(SupportReply.created_at).all()
    data["replies"] = [{"id": reply.id, "content": reply.content, "created_at": reply.created_at.replace(tzinfo=timezone.utc)} for reply in replies]
    return data


@router.get("/admin/tickets")
def all_tickets(db: Session = Depends(get_db), admin: User = Depends(permission_dependency("support.manage"))):
    rows = db.query(SupportTicket).order_by(SupportTicket.updated_at.desc()).limit(200).all()
    return [ticket_data(row, db, True) for row in rows]


@router.post("/admin/tickets/{ticket_id}/replies")
def reply(ticket_id: int, payload: TextInput, db: Session = Depends(get_db), admin: User = Depends(permission_dependency("support.manage"))):
    row = owned_ticket(ticket_id, db, admin)
    db.add(SupportReply(ticket_id=row.id, author_id=admin.id, content=payload.content))
    row.status, row.updated_at = "ANSWERED", datetime.utcnow()
    db.add(Notification(user_id=row.user_id, message="고객센터 문의에 답변이 도착했습니다.", link=f"/support/contact?ticket={row.id}"))
    db.commit()
    return {"message": "답변을 등록했습니다."}
