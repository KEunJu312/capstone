"""Content-only private messages, with context-addressed anonymous recipients."""
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, Post, Comment, NewsComment, Volunteer, VolunteerComment, PrivateMessage, Notification
from app.schemas import PlainTextInput
from app.security import get_current_user, require_community_access, ensure_not_blocked
from app.services.idempotency import fingerprint

ANONYMOUS = "익명 주민"
PAGE_SIZE = 20


def no_store(response: Response):
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/messages", tags=["Messages"], dependencies=[Depends(no_store)])


class MessageInput(PlainTextInput):
    model_config = ConfigDict(extra="forbid")
    target_type: Literal["post", "post_comment", "news_comment", "volunteer", "volunteer_comment", "message"]
    target_id: int = Field(gt=0)
    content: str = Field(min_length=1, max_length=2000)
    is_anonymous: bool = False
    request_key: UUID


class MessageView(BaseModel):
    id: int
    sender_name: str
    recipient_name: str
    content: str
    is_anonymous: bool
    is_read: bool
    incoming: bool
    reply_anonymous: bool
    created_at: datetime


class MessagePage(BaseModel):
    items: list[MessageView]
    total: int
    current_page: int
    total_pages: int


def message_data(row, user):
    return dict(id=row.id, sender_name=row.sender_name, recipient_name=row.recipient_name,
        content=row.content, is_anonymous=row.is_anonymous, is_read=row.is_read,
        incoming=row.recipient_id == user.id, reply_anonymous=row.recipient_name == ANONYMOUS,
        created_at=row.created_at)


def own_message(db, message_id, user):
    row = db.query(PrivateMessage).filter(PrivateMessage.id == message_id,
        or_(PrivateMessage.sender_id == user.id, PrivateMessage.recipient_id == user.id)).first()
    if row is None:
        raise HTTPException(404, "쪽지를 찾을 수 없습니다.")
    return row


def recipient(db, data, user):
    if data.target_type == "message":
        row = own_message(db, data.target_id, user)
        if row.recipient_id != user.id:
            raise HTTPException(404, "받은 쪽지에만 답장할 수 있습니다.")
        return row.sender_id, row.sender_name
    model = {"post": Post, "post_comment": Comment, "news_comment": NewsComment,
        "volunteer": Volunteer, "volunteer_comment": VolunteerComment}[data.target_type]
    row = db.get(model, data.target_id)
    if row is None or getattr(row, "deleted", False) or row.user_id is None:
        raise HTTPException(404, "쪽지를 보낼 작성자를 찾을 수 없습니다.")
    if isinstance(row, Comment):
        parent = db.get(Post, row.post_id)
        if not parent:
            raise HTTPException(404, "게시글을 찾을 수 없습니다.")
        ensure_not_blocked(db, user.id, parent.user_id)
    if isinstance(row, VolunteerComment):
        parent = db.get(Volunteer, row.volunteer_id)
        if not parent:
            raise HTTPException(404, "활동을 찾을 수 없습니다.")
        ensure_not_blocked(db, user.id, parent.user_id)
    author = db.get(User, row.user_id)
    if not author:
        raise HTTPException(404, "쪽지를 보낼 작성자를 찾을 수 없습니다.")
    return author.id, ANONYMOUS if getattr(row, "is_anonymous", False) else author.nickname or "동네 이웃"


@router.post("", response_model=MessageView, status_code=201)
def send_message(data: MessageInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # One actor lock makes retries and the per-minute budget consistent across workers.
    user = db.query(User).filter_by(id=user.id).populate_existing().with_for_update().one()
    require_community_access(user)
    request_hash = fingerprint(data.target_type, data.target_id, {"content": data.content, "anonymous": data.is_anonymous})
    old = db.query(PrivateMessage).filter_by(sender_id=user.id, request_key=str(data.request_key)).first()
    if old:
        if old.request_hash != request_hash:
            raise HTTPException(409, "전송 요청이 달라졌습니다. 쪽지를 다시 작성해 주세요.")
        return message_data(old, user)
    target_id, target_name = recipient(db, data, user)
    if target_id == user.id:
        raise HTTPException(400, "본인에게는 쪽지를 보낼 수 없습니다.")
    ensure_not_blocked(db, user.id, target_id)
    recent = db.query(PrivateMessage).filter(PrivateMessage.sender_id == user.id,
        PrivateMessage.created_at >= datetime.utcnow() - timedelta(minutes=1)).count()
    if recent >= 10:
        raise HTTPException(429, "쪽지를 너무 자주 보내고 있습니다. 잠시 후 다시 시도해 주세요.", headers={"Retry-After": "60"})
    row = PrivateMessage(sender_id=user.id, recipient_id=target_id,
        sender_name=ANONYMOUS if data.is_anonymous else user.nickname or "동네 이웃", recipient_name=target_name,
        content=data.content, is_anonymous=data.is_anonymous, request_key=str(data.request_key), request_hash=request_hash)
    db.add(row); db.flush()
    db.add(Notification(user_id=target_id, message=f"{row.sender_name}에게서 쪽지가 도착했습니다.",
        link=f"/messages?message={row.id}", dedupe_key=f"message:{row.id}"))
    db.commit(); db.refresh(row)
    return message_data(row, user)


@router.get("", response_model=MessagePage)
def mailbox(box: Literal["received", "sent"] = "received", page: int = Query(1, ge=1, le=100000),
            db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    column = PrivateMessage.recipient_id if box == "received" else PrivateMessage.sender_id
    query = db.query(PrivateMessage).filter(column == user.id)
    total = query.count()
    total_pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    page = min(page, total_pages)
    rows = query.order_by(PrivateMessage.created_at.desc(), PrivateMessage.id.desc()).offset((page-1)*PAGE_SIZE).limit(PAGE_SIZE).all()
    return dict(items=[message_data(row, user) for row in rows], total=total, current_page=page, total_pages=total_pages)


@router.get("/{message_id}", response_model=MessageView)
def get_message(message_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return message_data(own_message(db, message_id, user), user)


@router.patch("/{message_id}/read", response_model=MessageView)
def read_message(message_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = db.query(PrivateMessage).filter_by(id=message_id, recipient_id=user.id).first()
    if not row:
        raise HTTPException(404, "받은 쪽지를 찾을 수 없습니다.")
    row.is_read = True
    db.query(Notification).filter_by(user_id=user.id, dedupe_key=f"message:{row.id}").update({"is_read": True})
    db.commit(); db.refresh(row)
    return message_data(row, user)
