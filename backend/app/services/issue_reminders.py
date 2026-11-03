from datetime import datetime
from zoneinfo import ZoneInfo
from sqlalchemy import func, or_, and_, exists
from sqlalchemy.dialects.postgresql import insert
from app.models import IssueOutcome, IssueOutcomeCheck, IssueFollow, Post, User, UserPreference, Notification


def due_followups(db, user_id=None):
    today = datetime.now(ZoneInfo("Asia/Seoul")).date()
    latest = db.query(func.max(IssueOutcome.id).label("id")).group_by(IssueOutcome.post_id).subquery()
    blocked = exists().where(UserPreference.blocked.is_(True), or_(
        and_(UserPreference.owner_id == IssueFollow.user_id, UserPreference.target_id == Post.user_id),
        and_(UserPreference.owner_id == Post.user_id, UserPreference.target_id == IssueFollow.user_id)))
    checked = exists().where(IssueOutcomeCheck.outcome_id == IssueOutcome.id,
        IssueOutcomeCheck.user_id == IssueFollow.user_id, IssueOutcomeCheck.observed_on >= IssueOutcome.next_check_on)
    query = db.query(IssueFollow.user_id, Post.id, Post.title, IssueOutcome.id.label("outcome_id"), IssueOutcome.next_check_on).join(
        Post, Post.id == IssueFollow.post_id).join(IssueOutcome, IssueOutcome.post_id == Post.id).join(
        latest, latest.c.id == IssueOutcome.id).join(User, User.id == IssueFollow.user_id).filter(
        IssueFollow.reminder_opt_in.is_(True), IssueOutcome.next_check_on <= today,
        or_(IssueOutcome.user_id.is_(None), IssueOutcome.user_id != IssueFollow.user_id), ~blocked, ~checked)
    return query.filter(IssueFollow.user_id == user_id) if user_id else query


def send_reminders(db):
    count = 0
    for row in due_followups(db).yield_per(500):
        result = db.execute(insert(Notification).values(user_id=row.user_id,
            message=f"'{row.title[:30]}'의 재확인 날짜가 됐어요. 현장을 보셨다면 변화와 재발 여부를 알려 주세요.",
            link=f"/posts/{row.id}", is_read=False, created_at=datetime.utcnow(),
            dedupe_key=f"followup:{row.outcome_id}:{row.next_check_on}:{row.user_id}")
            .on_conflict_do_nothing(index_elements=[Notification.dedupe_key]))
        count += result.rowcount
    return count
