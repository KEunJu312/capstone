"""Resident-authored issue evidence and source-labelled proposal drafts."""
from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Post, User, Volunteer, IssueBrief, IssueContribution
from app.schemas import PlainTextInput
from app.security import get_current_user, require_community_access, ensure_not_blocked, visible_authors

router = APIRouter(prefix="/posts", tags=["Issue workspace"])
KINDS = {"EXPERIENCE": "직접 겪은 경험", "EVIDENCE": "확인할 근거", "ALTERNATIVE": "해결 대안", "CONCERN": "우려·다른 의견"}


class BriefInput(PlainTextInput):
    location: str = Field(min_length=1, max_length=200)
    observed_on: date
    affected: str = Field(min_length=1, max_length=1000)
    desired_change: str = Field(min_length=1, max_length=2000)
    revision: int = Field(ge=0)

    @field_validator("location", "affected", "desired_change")
    @classmethod
    def clean_text(cls, value):
        return PlainTextInput.plain_text(value)

    @field_validator("observed_on")
    @classmethod
    def not_future(cls, value):
        if value > datetime.now(ZoneInfo("Asia/Seoul")).date():
            raise ValueError("발생 시점은 오늘 이전으로 입력해 주세요.")
        return value


class ContributionInput(PlainTextInput):
    content: str = Field(min_length=1, max_length=2000)
    observed_on: date | None = None

    @field_validator("observed_on")
    @classmethod
    def not_future(cls, value):
        return BriefInput.not_future(value) if value else value


def issue(db, post_id, user, *, lock=False):
    query = db.query(Post).filter(Post.id == post_id, Post.post_type == "ISSUE", Post.is_notice.is_(False))
    post = (query.with_for_update() if lock else query).first()
    if not post:
        raise HTTPException(404, "생활 의견을 찾을 수 없습니다.")
    ensure_not_blocked(db, user.id, post.user_id)
    return post


def contributions(db, post_id, user):
    return visible_authors(db.query(IssueContribution).filter(IssueContribution.post_id == post_id), IssueContribution, user, db)


def brief_data(brief):
    return None if brief is None else {"location": brief.location, "observed_on": brief.observed_on,
        "affected": brief.affected, "desired_change": brief.desired_change, "revision": brief.revision,
        "updated_at": brief.updated_at}


def contribution_data(row, user):
    return {"id": row.id, "kind": row.kind, "content": row.content, "observed_on": row.observed_on,
        "updated_at": row.updated_at, "mine": row.user_id == user.id,
        "can_delete": row.user_id == user.id or user.is_admin}


@router.get("/{post_id}/workspace")
def workspace(post_id: int, page: int = Query(1, ge=1), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user)
    query = contributions(db, post_id, user)
    counts = dict(query.with_entities(IssueContribution.kind, func.count(IssueContribution.id)).group_by(IssueContribution.kind).all())
    return {"brief": brief_data(db.get(IssueBrief, post_id)), "can_edit": user.is_admin or post.user_id == user.id,
        "can_contribute": user.is_admin or post.region_id == user.region_id,
        "counts": {kind: counts.get(kind, 0) for kind in KINDS},
        "participant_count": query.with_entities(IssueContribution.user_id).distinct().count(),
        "total": sum(counts.values()), "page": page,
        "items": [contribution_data(row, user) for row in query.order_by(IssueContribution.id).offset((page - 1) * 20).limit(20)],
        "mine": [contribution_data(row, user) for row in query.filter(IssueContribution.user_id == user.id).all()]}


@router.put("/{post_id}/workspace/brief")
def save_brief(post_id: int, data: BriefInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user, lock=True)
    require_community_access(user)
    if not user.is_admin and post.user_id != user.id:
        raise HTTPException(403, "작성자와 관리자만 문제를 정리할 수 있습니다.")
    brief = db.get(IssueBrief, post_id)
    if data.revision != (brief.revision if brief else 0):
        raise HTTPException(409, "다른 변경이 있습니다. 새로고침 후 다시 작성해 주세요.")
    if brief is None:
        brief = IssueBrief(post_id=post_id)
        db.add(brief)
    for key, value in data.model_dump(exclude={"revision"}).items():
        setattr(brief, key, value)
    brief.revision = data.revision + 1
    brief.updated_at = datetime.utcnow()
    db.commit()
    return brief_data(brief)


@router.put("/{post_id}/workspace/contributions/{kind}")
def save_contribution(post_id: int, kind: Literal["EXPERIENCE", "EVIDENCE", "ALTERNATIVE", "CONCERN"], data: ContributionInput,
                      db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user, lock=True)
    require_community_access(user)
    if not user.is_admin and user.region_id != post.region_id:
        raise HTTPException(403, "해당 지역으로 인증된 계정만 의견을 보탤 수 있습니다.")
    if kind in ("EXPERIENCE", "EVIDENCE") and data.observed_on is None:
        raise HTTPException(422, "경험·근거를 확인한 날짜를 입력해 주세요.")
    row = db.query(IssueContribution).filter_by(post_id=post_id, user_id=user.id, kind=kind).first()
    if row is None:
        row = IssueContribution(post_id=post_id, user_id=user.id, kind=kind)
        db.add(row)
    row.content, row.observed_on, row.updated_at = data.content, data.observed_on, datetime.utcnow()
    db.commit()
    return contribution_data(row, user)


@router.delete("/{post_id}/workspace/contributions/{contribution_id}")
def delete_contribution(post_id: int, contribution_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Withdrawal remains possible after residence expiry or blocking the issue author.
    db.query(Post).filter(Post.id == post_id).with_for_update().first()
    row = db.query(IssueContribution).filter_by(id=contribution_id, post_id=post_id).first()
    if row is None:
        raise HTTPException(404, "의견을 찾을 수 없습니다.")
    if row.user_id != user.id and not user.is_admin:
        raise HTTPException(403, "삭제 권한이 없습니다.")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.get("/{post_id}/workspace/proposal")
def proposal(post_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Serialize with brief/contribution writers so exported text has a coherent source set.
    post = issue(db, post_id, user, lock=True)
    brief = db.get(IssueBrief, post_id)
    if brief is None:
        raise HTTPException(409, "작성자가 문제 정리를 저장한 뒤 초안을 만들 수 있습니다.")
    rows = contributions(db, post_id, user).order_by(IssueContribution.kind, IssueContribution.id).limit(1001).all()
    if len(rows) > 1000:
        raise HTTPException(409, "의견이 1,000건을 초과해 초안을 만들 수 없습니다. 관리자에게 문의해 주세요.")
    now = datetime.now(ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")
    lines = ["모여용 생활 문제 제안 초안", f"생성 시각: {now}",
        "용인시와 무관한 주민 플랫폼의 초안입니다. 공식 접수·검토·답변을 의미하지 않습니다.",
        "입력 내용은 작성자의 주장으로 사실 검증 전입니다. 제출 전 개인정보·사진 권리·내용을 확인하세요.",
        "열람자에게 보이는 의견 기준이며 차단·숨김 설정에 따라 포함 범위가 달라집니다.",
        "참여 계정 수는 실제 주민 수나 지역 전체의 대표성·찬성률을 의미하지 않습니다.",
        f"원문: 생활 의견 #{post.id} / 문제 정리 v{brief.revision}", f"제목: {post.title}",
        f"문제 설명: {post.content}", f"장소: {brief.location}", f"발생·확인 날짜: {brief.observed_on}",
        f"영향받는 대상: {brief.affected}", f"요청하는 변화: {brief.desired_change}",
        f"참여 계정: {len({row.user_id for row in rows})} / 의견: {len(rows)}건"]
    for kind, label in KINDS.items():
        selected = [row for row in rows if row.kind == kind]
        lines.append(f"\n[{label}] {len(selected)}건")
        for row in selected:
            lines.append(f"[의견 #{row.id} / 수정 {row.updated_at.isoformat()} UTC / 확인일 {row.observed_on or '미기재'}]\n{row.content}")
        if not selected:
            lines.append("아직 수집된 의견 없음")
    lines.append("\n[연결된 봉사 활동 — 해결 완료의 증거는 아닙니다]")
    activities = db.query(Volunteer).filter(Volunteer.issue_id == post_id).order_by(Volunteer.id).all()
    lines.extend(f"봉사 #{activity.id}: {activity.title}" for activity in activities)
    if not activities:
        lines.append("아직 연결된 활동 없음")
    lines.append("\n[제출 전 확인] 사실과 의견 구분 / 근거 확인 / 개인정보 제거 / 요청 내용 검토 / 제출 경로 직접 선택")
    return {"text": "\n\n".join(lines), "generated_at": now, "source_count": len(rows)}
