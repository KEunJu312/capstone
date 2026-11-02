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
from app.schemas import PlainTextInput, IssueBriefFields
from app.security import get_current_user, require_community_access, ensure_not_blocked, visible_authors

router = APIRouter(prefix="/posts", tags=["Issue workspace"])
KINDS = {"EXPERIENCE": "직접 겪은 경험", "EVIDENCE": "확인할 근거", "ALTERNATIVE": "해결 대안", "CONCERN": "우려·다른 의견"}


class BriefInput(IssueBriefFields):
    revision: int = Field(ge=0)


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


class CandidateReview(BaseModel):
    candidate_ref: str = Field(max_length=40)
    support_refs: list[str] = Field(default_factory=list, max_length=1000)
    concern_refs: list[str] = Field(default_factory=list, max_length=1000)
    question: str = Field(default="", max_length=1000)
    resident_action: str = Field(default="", max_length=1000)
    administration_request: str = Field(default="", max_length=1000)
    volunteer_id: int | None = Field(default=None, gt=0)

    @field_validator("question", "resident_action", "administration_request")
    @classmethod
    def clean_question(cls, value):
        return PlainTextInput.plain_text(value) if value.strip() else ""


class ProposalExport(BaseModel):
    fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")
    reviews: list[CandidateReview] = Field(default_factory=list, max_length=1000)


def current_proposal(db, post_id, user):
    from app.services.issue_proposal import build_document
    post = issue(db, post_id, user, lock=True)
    brief = db.get(IssueBrief, post_id)
    if brief is None:
        raise HTTPException(409, "작성자가 문제 정리를 저장한 뒤 초안을 만들 수 있습니다.")
    rows = contributions(db, post_id, user).order_by(IssueContribution.kind, IssueContribution.id).limit(1001).all()
    if len(rows) > 1000:
        raise HTTPException(409, "의견이 1,000건을 초과해 초안을 만들 수 없습니다. 관리자에게 문의해 주세요.")
    activities = db.query(Volunteer).filter(Volunteer.issue_id == post_id).order_by(Volunteer.id).all()
    try:
        return build_document(post, brief, rows, activities)
    except ValueError as error:
        raise HTTPException(409, "연결된 활동의 보상 설정을 관리자에게 확인해 주세요.") from error


@router.get("/{post_id}/workspace/proposal")
def proposal(post_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.services.issue_proposal import render_document
    document, fingerprint = current_proposal(db, post_id, user)
    now = datetime.now(ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")
    return {"text": render_document(document, now), "document": document, "fingerprint": fingerprint,
            "generated_at": now, "source_count": len(document["sources"])}


@router.post("/{post_id}/workspace/proposal/export")
def export_proposal(post_id: int, data: ProposalExport, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.services.issue_proposal import render_document
    document, fingerprint = current_proposal(db, post_id, user)
    if fingerprint != data.fingerprint:
        raise HTTPException(409, "원문이나 공개 범위가 바뀌었습니다. 초안을 다시 만들어 검토해 주세요.")
    candidates = {candidate["ref"] for candidate in document["candidates"]}
    sources = {source["ref"]: source["kind"] for source in document["sources"]}
    activities = {activity["id"] for activity in document["activities"]}
    seen = set()
    if sum(len(r.support_refs) + len(r.concern_refs) for r in data.reviews) > 2000:
        raise HTTPException(422, "한 초안에 연결할 수 있는 출처는 2,000개까지입니다.")
    for review in data.reviews:
        if review.candidate_ref not in candidates or review.candidate_ref in seen:
            raise HTTPException(422, "해결안 출처를 확인해 주세요.")
        seen.add(review.candidate_ref)
        if review.volunteer_id is not None and (not review.resident_action or review.volunteer_id not in activities):
            raise HTTPException(422, "주민 활동 내용을 작성하고 이 생활 문제에 연결된 봉사를 선택해 주세요.")
        for refs, allowed in ((review.support_refs, {"EXPERIENCE", "EVIDENCE"}), (review.concern_refs, {"CONCERN"})):
            if len(refs) != len(set(refs)) or any(sources.get(ref) not in allowed for ref in refs):
                raise HTTPException(422, "연결한 의견의 출처와 종류를 확인해 주세요.")
    now = datetime.now(ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")
    return {"text": render_document(document, now, data.reviews), "generated_at": now, "fingerprint": fingerprint}
