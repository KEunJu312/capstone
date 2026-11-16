"""Shared one-level replies; page changes never reload the containing post."""
from fastapi import HTTPException
from sqlalchemy.orm import joinedload
from sqlalchemy import and_, func, or_
from app.security import visible_authors, ensure_not_blocked
from app.permissions import has_permission

PAGE_SIZE = 6


def nickname(comment):
    if comment.deleted:
        return "삭제된 댓글"
    if getattr(comment, "is_anonymous", False):
        return "익명 주민"
    return comment.author.nickname if comment.author and comment.author.nickname else "동네 이웃"


def comment_data(comment, viewer, parent=None):
    anonymous = getattr(comment, "is_anonymous", False)
    return dict(id=comment.id, content="삭제된 댓글입니다." if comment.deleted else comment.content,
        user_id=None if anonymous or comment.deleted else comment.user_id,
        is_anonymous=anonymous, is_owner=bool(viewer and viewer.id == comment.user_id),
        can_delete=bool(viewer and (viewer.id == comment.user_id or has_permission(viewer,
            "activities.manage" if comment.__tablename__ == "volunteer_comments" else "posts.moderate"))),
        created_at=comment.created_at, author_nickname=nickname(comment), parent_id=comment.parent_id,
        author_profile_image_url=None if anonymous or comment.deleted or not comment.author else comment.author.profile_image_url,
        reply_to=nickname(parent) if parent else None, deleted=comment.deleted)


def comment_page(db, model, owner_column, owner_id, viewer, page, focus_id=None):
    query = visible_authors(db.query(model), model, viewer, db).filter(owner_column == owner_id)
    total = query.count()
    total_pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    thread = func.coalesce(model.parent_id, model.id)
    focus = query.filter(model.id == focus_id).first() if focus_id is not None else None
    if focus:
        thread_id = focus.parent_id or focus.id
        before = query.filter(or_(thread < thread_id, and_(thread == thread_id, model.id < focus.id))).count()
        page = before // PAGE_SIZE + 1
    page = min(page, total_pages)
    comments = query.options(joinedload(model.author)).order_by(thread, model.id).offset((page-1)*PAGE_SIZE).limit(PAGE_SIZE).all()
    parents = {c.id: c for c in visible_authors(db.query(model), model, viewer, db).options(joinedload(model.author)).filter(
        model.id.in_([c.parent_id for c in comments if c.parent_id])).all()}
    return dict(items=[comment_data(c, viewer, parents.get(c.parent_id)) for c in comments],
        total=total, current_page=page, total_pages=total_pages, page_size=PAGE_SIZE)


def reply_parent(db, model, owner_column, owner_id, parent_id, user):
    if parent_id is None:
        return None
    parent = db.query(model).filter(model.id == parent_id, owner_column == owner_id).with_for_update().first()
    if not parent or parent.deleted:
        raise HTTPException(404, "답글을 달 댓글을 찾을 수 없습니다.")
    if parent.parent_id is not None:
        raise HTTPException(422, "답글은 원래 댓글에 한 단계까지만 달 수 있습니다.")
    ensure_not_blocked(db, user.id, parent.user_id)
    return parent


def remove_comment(db, model, comment):
    # Keep a blank parent so another resident's replies retain their context.
    if db.query(model.id).filter(model.parent_id == comment.id).first():
        comment.content, comment.deleted = "", True
    else:
        db.delete(comment)
