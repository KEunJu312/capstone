from app.permissions import has_permission
"""Resident-authored issue evidence and source-labelled proposal drafts."""
from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Post, User, Volunteer, IssueBrief, IssueContribution, IssueReviewVersion, IssueOutcome, IssueOutcomeCheck
from app.schemas import PlainTextInput, IssueBriefFields
from app.security import get_current_user, require_community_access, ensure_not_blocked, visible_authors
from app.services import proposal_assistant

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
    post = (query.populate_existing().with_for_update() if lock else query).first()
    if not post:
        raise HTTPException(404, "생활 의견을 찾을 수 없습니다.")
    ensure_not_blocked(db, user.id, post.user_id)
    return post


def contributions(db, post_id, user):
    return visible_authors(db.query(IssueContribution).filter(IssueContribution.post_id == post_id), IssueContribution, user, db)


def brief_data(brief):
    return None if brief is None else {"location": brief.location, "observed_on": brief.observed_on,
        "affected": brief.affected, "desired_change": brief.desired_change, "success_criterion": brief.success_criterion, "revision": brief.revision,
        "updated_at": brief.updated_at}


def contribution_data(row, user):
    return {"id": row.id, "kind": row.kind, "content": row.content, "observed_on": row.observed_on,
        "updated_at": row.updated_at, "mine": row.user_id == user.id,
        "can_delete": row.user_id == user.id or has_permission(user, "issues.manage")}


@router.get("/{post_id}/workspace")
def workspace(post_id: int, page: int = Query(1, ge=1), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user)
    query = contributions(db, post_id, user)
    counts = dict(query.with_entities(IssueContribution.kind, func.count(IssueContribution.id)).group_by(IssueContribution.kind).all())
    return {"brief": brief_data(db.get(IssueBrief, post_id)), "can_edit": has_permission(user, "issues.manage") or post.user_id == user.id,
        "assistant_available": proposal_assistant.configuration() is not None,
        "can_contribute": has_permission(user, "issues.manage") or post.region_id == user.region_id,
        "counts": {kind: counts.get(kind, 0) for kind in KINDS},
        "participant_count": query.with_entities(IssueContribution.user_id).distinct().count(),
        "total": sum(counts.values()), "page": page,
        "items": [contribution_data(row, user) for row in query.order_by(IssueContribution.id).offset((page - 1) * 20).limit(20)],
        "mine": [contribution_data(row, user) for row in query.filter(IssueContribution.user_id == user.id).all()]}


@router.put("/{post_id}/workspace/brief")
def save_brief(post_id: int, data: BriefInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user, lock=True)
    require_community_access(user)
    if not has_permission(user, "issues.manage") and post.user_id != user.id:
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
    if not has_permission(user, "issues.manage") and user.region_id != post.region_id:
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
    if row.user_id != user.id and not has_permission(user, "issues.manage"):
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
    selected_candidate_ref: str | None = Field(default=None, max_length=40)
    selection_reason: str = Field(default="", max_length=1000)
    assignee: str = Field(default="", max_length=100)
    due_on: date | None = None

    @field_validator("selection_reason", "assignee")
    @classmethod
    def clean_text(cls, value):
        return PlainTextInput.plain_text(value) if value.strip() else ""


class ReviewSave(ProposalExport):
    revision: int = Field(ge=0)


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
    from app.services.issue_proposal import render_document, submission_draft
    document, fingerprint = current_proposal(db, post_id, user)
    now = datetime.now(ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")
    version_query = db.query(IssueReviewVersion).filter_by(post_id=post_id).order_by(IssueReviewVersion.revision.desc())
    latest = version_query.first()
    versions = version_query.with_entities(IssueReviewVersion.revision, IssueReviewVersion.editor_role,
        IssueReviewVersion.created_at, IssueReviewVersion.user_id).limit(20).all()
    visible_review = latest is not None and latest.user_id is not None and visible_authors(db.query(IssueReviewVersion).filter_by(id=latest.id), IssueReviewVersion, user, db).first() is not None
    post = db.get(Post, post_id)
    return {"text": render_document(document, now), "document": document, "fingerprint": fingerprint,
            "submission": submission_draft(document),
            "generated_at": now, "source_count": len(document["sources"]),
            "can_save": has_permission(user, "issues.manage") or post.user_id == user.id,
            "saved_review": None if latest is None else {"revision": latest.revision,
                "stale": latest.fingerprint != fingerprint or not visible_review,
                "payload": latest.payload if latest.fingerprint == fingerprint and visible_review else None},
            "history": [{"revision": v.revision, "editor_role": v.editor_role,
                         "created_at": v.created_at, "mine": v.user_id == user.id} for v in versions]}


@router.post("/{post_id}/workspace/proposal/export")
def export_proposal(post_id: int, data: ProposalExport, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.services.issue_proposal import render_document
    document, fingerprint = current_proposal(db, post_id, user)
    validate_review(document, fingerprint, data)
    now = datetime.now(ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")
    return {"text": render_document(document, now, data.reviews, data), "generated_at": now, "fingerprint": fingerprint}


class AssistantInput(BaseModel):
    fingerprint: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    context: str | None = Field(default=None, max_length=2048)
    answers: list[proposal_assistant.Answer] = Field(default_factory=list, max_length=4)
    skipped_fields: list[proposal_assistant.FieldName] = Field(default_factory=list, max_length=4)
    draft_now: bool = False
    use_ai: bool = False
    kind: proposal_assistant.DraftKind = "auto"

    @model_validator(mode="after")
    def unique_answers(self):
        if len({answer.field for answer in self.answers}) != len(self.answers):
            raise ValueError("같은 항목에 대한 답변이 중복되었습니다.")
        if len(set(self.skipped_fields)) != len(self.skipped_fields) or set(self.skipped_fields).intersection(answer.field for answer in self.answers):
            raise ValueError("답변과 건너뛴 항목을 확인해 주세요.")
        if (self.answers or self.skipped_fields or self.context) and not self.fingerprint:
            raise ValueError("초안을 다시 시작해 주세요.")
        return self


def assistant_source(db, post_id, user):
    post = issue(db, post_id, user)
    require_community_access(user)
    if post.user_id != user.id and not has_permission(user, "issues.manage"):
        raise HTTPException(403, "작성자와 관리자만 제출 초안을 만들 수 있습니다.")
    return proposal_assistant.source_document(post, db.get(IssueBrief, post_id))


@router.post("/{post_id}/workspace/proposal/assistant")
def assist_proposal(post_id: int, data: AssistantInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.security_windows import consume_budget
    document, fingerprint = assistant_source(db, post_id, user)
    user_id, session_version = user.id, user.session_version
    if data.fingerprint and data.fingerprint != fingerprint:
        raise HTTPException(409, "원문이 바뀌었습니다. 입력을 보관하고 초안을 다시 시작해 주세요.")
    config = proposal_assistant.configuration() if data.use_ai else None
    if data.use_ai and not config:
        raise HTTPException(503, "AI 작성 도우미를 잠시 사용할 수 없습니다. 입력한 내용은 유지됩니다. 잠시 후 다시 시도해 주세요.")
    try:
        known = proposal_assistant.read_context(data.context, fingerprint, data.answers)
    except ValueError as error:
        raise HTTPException(409, str(error)) from None
    if config:
        consume_budget(db, "proposal-ai-user", str(user.id), 12, 3600)
    # Never keep a DB connection or row lock while waiting for an external model.
    db.commit()
    try:
        result = proposal_assistant.generate(document, data.answers, data.draft_now, config, data.kind, data.skipped_fields,
            known, before_attempt=lambda: consume_budget(db, "proposal-ai-global", "generation", 100, 86400))
    except proposal_assistant.gemini_transport.Unavailable as error:
        raise HTTPException(503, str(error), headers={"Retry-After": "10"}) from None
    db.expire_all()
    current_user = db.query(User).filter(User.id == user_id).first()
    if current_user is None or current_user.session_version != session_version:
        raise HTTPException(401, "다시 로그인해 주세요.")
    if assistant_source(db, post_id, current_user)[1] != fingerprint:
        raise HTTPException(409, "작성 중 원문이 바뀌었습니다. 초안을 다시 시작해 주세요.")
    context = proposal_assistant.sign_context(fingerprint, data.answers, result.pop("known_fields"))
    return {"fingerprint": fingerprint, "context": context, **result}


class SubmissionText(PlainTextInput):
    fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")
    source_mode: Literal["review", "assistant"] = "review"
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=20000)

    @field_validator("title", "body")
    @classmethod
    def clean_text(cls, value):
        return PlainTextInput.plain_text(value)


@router.post("/{post_id}/workspace/proposal/submission-text")
def prepare_submission_text(post_id: int, data: SubmissionText, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _, fingerprint = assistant_source(db, post_id, user) if data.source_mode == "assistant" else current_proposal(db, post_id, user)
    if data.fingerprint != fingerprint:
        raise HTTPException(409, "원문이나 공개 범위가 바뀌었습니다. 초안을 다시 만들어 검토해 주세요.")
    # These are our editor limits, not unverified limits of the receiving agency.
    return {"title": data.title, "body": data.body,
            "text": f"제목: {data.title}\n\n{data.body}", "fingerprint": fingerprint}


def validate_review(document, fingerprint, data):
    if fingerprint != data.fingerprint:
        raise HTTPException(409, "원문이나 공개 범위가 바뀌었습니다. 초안을 다시 만들어 검토해 주세요.")
    candidates = {candidate["ref"] for candidate in document["candidates"]}
    sources = {source["ref"]: source["kind"] for source in document["sources"]}
    activities = {activity["id"] for activity in document["activities"]}
    if data.selected_candidate_ref is not None:
        if data.selected_candidate_ref not in candidates or not data.selection_reason:
            raise HTTPException(422, "추진할 해결안을 선택하고 선택 이유를 적어 주세요.")
    seen = set()
    if sum(len(r.support_refs) + len(r.concern_refs) for r in data.reviews) > 2000:
        raise HTTPException(422, "한 초안에 연결할 수 있는 출처는 2,000개까지입니다.")
    for review in data.reviews:
        if review.candidate_ref not in candidates or review.candidate_ref in seen:
            raise HTTPException(422, "해결안 출처를 확인해 주세요.")
        seen.add(review.candidate_ref)
        if review.volunteer_id is not None and review.volunteer_id not in activities:
            raise HTTPException(422, "이 생활 문제에 연결된 봉사를 선택해 주세요.")
        for refs, allowed in ((review.support_refs, {"EXPERIENCE", "EVIDENCE"}), (review.concern_refs, {"CONCERN"})):
            if len(refs) != len(set(refs)) or any(sources.get(ref) not in allowed for ref in refs):
                raise HTTPException(422, "연결한 의견의 출처와 종류를 확인해 주세요.")


@router.put("/{post_id}/workspace/proposal/review")
def save_review(post_id: int, data: ReviewSave, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user, lock=True)
    require_community_access(user)
    if not has_permission(user, "issues.manage") and post.user_id != user.id:
        raise HTTPException(403, "작성자와 관리자만 공동 검토본을 저장할 수 있습니다.")
    document, fingerprint = current_proposal(db, post_id, user)
    validate_review(document, fingerprint, data)
    revision = db.query(func.max(IssueReviewVersion.revision)).filter_by(post_id=post_id).scalar() or 0
    if data.revision != revision:
        raise HTTPException(409, "다른 사람이 검토본을 저장했습니다. 저장본을 다시 불러와 주세요.")
    db.add(IssueReviewVersion(post_id=post_id, revision=revision + 1, user_id=user.id,
        editor_role="관리자" if has_permission(user, "issues.manage") else "작성자", fingerprint=fingerprint,
        payload=data.model_dump(mode="json", exclude={"revision", "fingerprint"})))
    db.commit()
    return {"revision": revision + 1}


Result = Literal["IMPROVED", "PARTIAL", "UNRESOLVED", "RECURRED"]


class OutcomeInput(PlainTextInput):
    result: Result
    action: str = Field(min_length=1, max_length=2000)
    before: str = Field(min_length=1, max_length=2000)
    after: str = Field(min_length=1, max_length=2000)
    observed_on: date
    next_check_on: date | None = None
    volunteer_id: int | None = Field(default=None, gt=0)
    evidence_url: str | None = Field(default=None, max_length=2000)

    @field_validator("evidence_url")
    @classmethod
    def safe_evidence(cls, value):
        if not value:
            return None
        from urllib.parse import urlsplit
        parsed = urlsplit(value)
        if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password or any(c.isspace() for c in value):
            raise ValueError("공개 자료의 http 또는 https 주소를 입력해 주세요.")
        return value


    @field_validator("action", "before", "after")
    @classmethod
    def clean_observation(cls, value):
        return PlainTextInput.plain_text(value)

    @field_validator("observed_on")
    @classmethod
    def not_future(cls, value):
        return IssueBriefFields.not_future(value)

    @model_validator(mode="after")
    def ordered_dates(self):
        if self.next_check_on and self.next_check_on < self.observed_on:
            raise ValueError("다음 확인일은 관찰일과 같거나 이후여야 합니다.")
        return self


class OutcomeCheckInput(PlainTextInput):
    result: Result
    content: str = Field(min_length=1, max_length=2000)
    observed_on: date

    @field_validator("observed_on")
    @classmethod
    def not_future(cls, value):
        return IssueBriefFields.not_future(value)


@router.get("/{post_id}/workspace/outcomes")
def outcomes(post_id: int, page: int = Query(1, ge=1), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user)
    query = visible_authors(db.query(IssueOutcome).filter_by(post_id=post_id), IssueOutcome, user, db)
    rows = query.order_by(IssueOutcome.id.desc()).offset((page - 1) * 20).limit(20).all()
    check_query = visible_authors(db.query(IssueOutcomeCheck).filter(IssueOutcomeCheck.outcome_id.in_([r.id for r in rows])), IssueOutcomeCheck, user, db)
    counts = dict(check_query.with_entities(IssueOutcomeCheck.outcome_id, func.count(IssueOutcomeCheck.id)).group_by(IssueOutcomeCheck.outcome_id).all())
    checks = check_query.order_by(IssueOutcomeCheck.id.desc()).limit(200).all()
    included = {c.id for c in checks}
    checks.extend(c for c in check_query.filter_by(user_id=user.id) if c.id not in included)
    grouped = {}
    for c in checks:
        grouped.setdefault(c.outcome_id, []).append({"id": c.id, "review_status": c.review_status, "review_note": c.review_note, "result": c.result, "content": c.content,
            "observed_on": c.observed_on, "mine": c.user_id == user.id})
    latest_id = db.query(func.max(IssueOutcome.id)).filter_by(post_id=post_id).scalar()
    can_check = has_permission(user, "issues.manage") or user.region_id == post.region_id
    try:
        require_community_access(user)
    except HTTPException:
        can_check = False
    from app.models import IssueFollow, VolunteerCertification
    following = db.query(IssueFollow).filter_by(user_id=user.id, post_id=post_id).first()
    linked = db.query(Volunteer.id, Volunteer.title, func.count(VolunteerCertification.id)).outerjoin(
        VolunteerCertification, (VolunteerCertification.volunteer_id == Volunteer.id) & (VolunteerCertification.status == "APPROVED")).filter(
        Volunteer.issue_id == post_id).group_by(Volunteer.id, Volunteer.title).order_by(Volunteer.id.desc()).limit(100).all()
    return {"can_edit": has_permission(user, "issues.manage") or post.user_id == user.id,
        "can_review": has_permission(user, "issues.manage") and post.user_id != user.id,
        "reminder_opt_in": bool(following and following.reminder_opt_in),
        "activities": [{"id": i, "title": t, "approved_count": n} for i,t,n in linked], "total": query.count(),
        "items": [{"id": row.id, "result": row.result, "action": row.action, "before": row.before,
            "after": row.after, "volunteer_id": row.volunteer_id, "evidence_url": row.evidence_url, "observed_on": row.observed_on, "next_check_on": row.next_check_on,
            "created_at": row.created_at, "can_check": can_check and row.id == latest_id and row.user_id != user.id,
            "check_count": counts.get(row.id, 0), "checks": grouped.get(row.id, [])} for row in rows]}


@router.post("/{post_id}/workspace/outcomes")
def save_outcome(post_id: int, data: OutcomeInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user, lock=True)
    require_community_access(user)
    if not has_permission(user, "issues.manage") and user.id != post.user_id:
        raise HTTPException(403, "작성자와 관리자만 활동 결과를 등록할 수 있습니다.")
    if data.volunteer_id and not db.query(Volunteer).filter_by(id=data.volunteer_id, issue_id=post_id).first():
        raise HTTPException(422, "이 생활 의견에 연결된 활동을 선택해 주세요.")
    row = IssueOutcome(post_id=post_id, user_id=user.id, **data.model_dump())
    db.add(row)
    # A new observation invalidates the previous resolution until checked again.
    if post.issue_status == "RESOLVED":
        from app.services.issue_progress import record_status
        record_status(db, post, "PARTICIPATING", "새 관찰 결과가 등록되어 재확인이 필요합니다.")
    db.commit()
    return {"id": row.id}


@router.put("/{post_id}/workspace/outcomes/{outcome_id}/check")
def check_outcome(post_id: int, outcome_id: int, data: OutcomeCheckInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    post = issue(db, post_id, user, lock=True)
    require_community_access(user)
    if not has_permission(user, "issues.manage") and user.region_id != post.region_id:
        raise HTTPException(403, "해당 지역으로 인증된 계정만 재확인할 수 있습니다.")
    latest = db.query(IssueOutcome).filter_by(post_id=post_id).order_by(IssueOutcome.id.desc()).first()
    if latest is None or latest.id != outcome_id:
        raise HTTPException(409, "가장 최근 활동 결과를 불러와 재확인해 주세요.")
    if latest.user_id:
        ensure_not_blocked(db, user.id, latest.user_id)
    if latest.user_id == user.id:
        raise HTTPException(403, "결과를 등록한 계정 외 다른 참여자가 재확인해 주세요.")
    if data.observed_on < latest.observed_on:
        raise HTTPException(422, "활동 결과의 관찰일 이후 기록으로 재확인해 주세요.")
    row = db.query(IssueOutcomeCheck).filter_by(outcome_id=outcome_id, user_id=user.id).first()
    if row is None:
        row = IssueOutcomeCheck(outcome_id=outcome_id, user_id=user.id)
        db.add(row)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    row.updated_at = datetime.utcnow()
    row.review_status = row.review_note = row.reviewed_by = row.reviewed_at = None
    if data.result != "IMPROVED" and post.issue_status == "RESOLVED":
        from app.services.issue_progress import record_status
        record_status(db, post, "PARTICIPATING", "미개선·부분 개선·재발 관찰이 등록되어 다시 확인합니다.")
    db.commit()
    return {"saved": True}


class ReminderInput(BaseModel):
    enabled: bool


@router.put("/{post_id}/workspace/reminder")
def reminder(post_id: int, data: ReminderInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.models import IssueFollow
    from sqlalchemy import text
    # Share the lock with the existing scrap toggle to prevent duplicate follow rows.
    if db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"issue-follow:{user.id}:{post_id}"})
    if data.enabled:
        issue(db, post_id, user)
    row = db.query(IssueFollow).filter_by(user_id=user.id, post_id=post_id).first()
    if row is None and data.enabled:
        row = IssueFollow(user_id=user.id, post_id=post_id)
        db.add(row)
    if row:
        row.reminder_opt_in = data.enabled
    db.commit()
    return {"reminder_opt_in": data.enabled}


class ReviewCheckInput(PlainTextInput):
    status: Literal["CONFIRMED", "DISMISSED"]
    note: str = Field(min_length=5, max_length=1000)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value):
        return PlainTextInput.plain_text(value)


@router.put("/{post_id}/workspace/checks/{check_id}/review")
def review_check(post_id: int, check_id: int, data: ReviewCheckInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.permissions import require_permission
    require_permission(user, "issues.manage")
    post = issue(db, post_id, user, lock=True)
    row = db.query(IssueOutcomeCheck).join(IssueOutcome).filter(IssueOutcome.post_id == post_id, IssueOutcomeCheck.id == check_id).first()
    if row is None:
        raise HTTPException(404, "재확인 기록을 찾을 수 없습니다.")
    outcome = db.get(IssueOutcome, row.outcome_id)
    if user.id in (row.user_id, outcome.user_id, post.user_id):
        raise HTTPException(403, "본인이 작성·참여한 결과의 검토는 다른 운영자가 진행해야 합니다.")
    if row.result == "IMPROVED":
        raise HTTPException(422, "미개선·재발 이견만 검토할 수 있습니다.")
    row.review_status, row.review_note = data.status, data.note
    row.reviewed_by, row.reviewed_at = user.id, datetime.utcnow()
    if data.status == "CONFIRMED" and post.issue_status == "RESOLVED":
        from app.services.issue_progress import record_status
        record_status(db, post, "PARTICIPATING", "운영자가 미개선·재발 기록을 확인했습니다.")
    db.commit()
    return {"review_status": row.review_status}


class SubmissionInput(PlainTextInput):
    stage: Literal["SUBMITTED", "RESPONDED", "FOLLOW_UP"]
    agency: str = Field(min_length=1, max_length=100)
    recorded_on: date
    summary: str = Field(min_length=1, max_length=2000)

    @field_validator("agency", "summary")
    @classmethod
    def clean_submission(cls, value):
        return PlainTextInput.plain_text(value)

    @field_validator("recorded_on")
    @classmethod
    def not_future(cls, value):
        return IssueBriefFields.not_future(value)


@router.get("/{post_id}/workspace/submissions")
def submissions(post_id: int, page: int = Query(1, ge=1), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.models import IssueSubmission
    post = issue(db, post_id, user)
    query = visible_authors(db.query(IssueSubmission).filter_by(post_id=post_id), IssueSubmission, user, db)
    return {"can_edit": post.user_id == user.id or has_permission(user, "issues.manage"), "total": query.count(),
        "items": [{"id": r.id, "stage": r.stage, "agency": r.agency, "recorded_on": r.recorded_on, "summary": r.summary}
                  for r in query.order_by(IssueSubmission.id.desc()).offset((page-1)*20).limit(20)]}


@router.post("/{post_id}/workspace/submissions", status_code=201)
def save_submission(post_id: int, data: SubmissionInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.models import IssueSubmission
    post = issue(db, post_id, user, lock=True)
    require_community_access(user)
    if user.id != post.user_id and not has_permission(user, "issues.manage"):
        raise HTTPException(403, "작성자 또는 생활 의견 운영자만 기록할 수 있습니다.")
    row = IssueSubmission(post_id=post_id, user_id=user.id, **data.model_dump())
    db.add(row)
    db.commit()
    return {"id": row.id, "notice": "참여자가 직접 기록한 내용이며 기관의 공식 확인이 아닙니다."}
