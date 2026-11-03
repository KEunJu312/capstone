"""Record status changes consistently; a community check is not official verification."""
from fastapi import HTTPException
from sqlalchemy import or_
from app.models import IssueOutcome, IssueOutcomeCheck, IssueHistory, IssueFollow, Notification, VolunteerCertification


def require_resolution_evidence(db, post_id):
    latest = db.query(IssueOutcome).filter_by(post_id=post_id).order_by(IssueOutcome.id.desc()).first()
    if latest is None or latest.result != "IMPROVED":
        raise HTTPException(409, "먼저 개선 결과와 전후 관찰 기록을 등록해 주세요.")
    if latest.volunteer_id and not db.query(VolunteerCertification.id).filter_by(volunteer_id=latest.volunteer_id, status="APPROVED").first():
        raise HTTPException(409, "연결된 활동의 인증 승인을 먼저 확인해 주세요.")
    checks = db.query(IssueOutcomeCheck.id).filter(IssueOutcomeCheck.outcome_id == latest.id)
    if not checks.filter(IssueOutcomeCheck.result == "IMPROVED", IssueOutcomeCheck.user_id != latest.user_id, IssueOutcomeCheck.observed_on >= (latest.next_check_on or latest.observed_on)).first():
        raise HTTPException(409, "예정된 확인일 이후 결과 작성자 외 다른 참여자의 개선 재확인이 필요합니다.")
    if checks.filter(IssueOutcomeCheck.result != "IMPROVED", or_(IssueOutcomeCheck.review_status.is_(None), IssueOutcomeCheck.review_status != "DISMISSED")).first():
        raise HTTPException(409, "미개선·부분 개선·재발 의견이 있습니다. 현장을 다시 확인해 주세요.")


def record_status(db, post, status, memo):
    post.issue_status, post.admin_memo = status, memo
    db.add(IssueHistory(post_id=post.id, status=status, admin_memo=memo))
    label = {"REVIEW": "검토 중", "PARTICIPATING": "주민 참여 중", "RESOLVED": "해결됨"}[status]
    recipients = {post.user_id}
    recipients.update(row.user_id for row in db.query(IssueFollow).filter_by(post_id=post.id))
    db.add_all([Notification(user_id=user_id, message=f"생활 의견 '{post.title[:30]}' 상태가 '{label}'(으)로 변경되었습니다.",
                             link=f"/posts/{post.id}") for user_id in recipients])
