"""Explicit deletion order works with deployed FKs even when CASCADE is absent."""
from sqlalchemy import or_, select, cast, String, literal
from fastapi import HTTPException
from app import models as m
from app.uploads import delete_post_image, delete_profile_image, delete_certification_image


def delete_account(db, user_id, reason="OTHER", detail=""):
    user = db.query(m.User).filter_by(id=user_id).with_for_update().first()
    if not user:
        raise HTTPException(404, '사용자를 찾을 수 없습니다.')
    from app.services.withdrawals import record_withdrawal
    record_withdrawal(db, user, reason, detail)
    message_keys = select(literal("message:") + cast(m.PrivateMessage.id, String)).where(or_(m.PrivateMessage.sender_id == user_id, m.PrivateMessage.recipient_id == user_id))
    # Remove counterpart notifications too: they contain the departing sender's display name.
    db.query(m.Notification).filter(m.Notification.dedupe_key.in_(message_keys)).delete(synchronize_session=False)
    db.query(m.PrivateMessage).filter(or_(m.PrivateMessage.sender_id == user_id, m.PrivateMessage.recipient_id == user_id)).delete(synchronize_session=False)
    db.query(m.NewsFeedback).filter_by(user_id=user_id).delete(synchronize_session=False)
    db.query(m.NewsComment).filter_by(user_id=user_id).delete(synchronize_session=False)
    db.query(m.IssueSubmission).filter_by(user_id=user_id).delete(synchronize_session=False)
    db.query(m.IssueOutcomeCheck).filter_by(reviewed_by=user_id).update({"reviewed_by": None, "review_note": None}, synchronize_session=False)
    profile_image = user.profile_image_url
    post_images = [url for (url,) in db.query(m.Post.image_url).filter(m.Post.user_id == user_id).all() if url]
    tickets = select(m.SupportTicket.id).where(m.SupportTicket.user_id == user_id)
    db.query(m.SupportReply).filter(m.SupportReply.author_id == user_id).update({"author_id": None}, synchronize_session=False)
    db.query(m.PlatformNotice).filter(m.PlatformNotice.author_id == user_id).update({"author_id": None}, synchronize_session=False)
    posts = select(m.Post.id).where(m.Post.user_id == user_id)
    volunteers = select(m.Volunteer.id).where(m.Volunteer.user_id == user_id)
    certification_images = [url for (url,) in db.query(m.MissionVerification.photo_url).filter_by(user_id=user_id).all()]
    certification_images += [url for (url,) in db.query(m.VolunteerCertification.image_url).filter(
        or_(m.VolunteerCertification.user_id == user_id, m.VolunteerCertification.volunteer_id.in_(volunteers))).all()]
    db.query(m.MissionVerification).filter(m.MissionVerification.reviewed_by == user_id).update(
        {'reviewed_by':None}, synchronize_session=False)
    # Activities owned by other residents can outlive their linked issue post.
    db.query(m.Volunteer).filter(m.Volunteer.issue_id.in_(posts)).update(
        {'issue_id':None}, synchronize_session=False)
    affected = select(m.IssueOutcome.post_id).where(or_(m.IssueOutcome.user_id == user_id,
        m.IssueOutcome.id.in_(select(m.IssueOutcomeCheck.outcome_id).where(m.IssueOutcomeCheck.user_id == user_id))))
    resolved = db.query(m.Post).filter(m.Post.id.in_(affected), m.Post.user_id != user_id,
        m.Post.issue_status == 'RESOLVED').populate_existing().with_for_update().all()
    # Keep version numbers for conflict detection, but erase the departing editor's text.
    db.query(m.IssueReviewVersion).filter_by(user_id=user_id).update({'payload': {}}, synchronize_session=False)
    db.query(m.IssueOutcomeCheck).filter_by(user_id=user_id).delete(synchronize_session=False)
    db.query(m.IssueOutcome).filter_by(user_id=user_id).delete(synchronize_session=False)
    from app.services.issue_progress import require_resolution_evidence, record_status
    for post in resolved:
        try:
            require_resolution_evidence(db, post.id)
        except HTTPException as error:
            if error.status_code != 409:
                raise
            record_status(db, post, 'PARTICIPATING', '참여 기록이 삭제되어 해결 근거를 다시 확인합니다.')
    for model, condition in (
        (m.AccountChallenge, m.AccountChallenge.user_id == user_id),
        (m.UserPreference, or_(m.UserPreference.owner_id == user_id, m.UserPreference.target_id == user_id)),
        (m.SupportReply, m.SupportReply.ticket_id.in_(tickets)),
        (m.SupportTicket, m.SupportTicket.user_id == user_id),
        (m.IdempotencyRecord, m.IdempotencyRecord.user_id == user_id),
        (m.MissionVerification, m.MissionVerification.user_id == user_id),
        (m.Purchase, m.Purchase.user_id == user_id),
        (m.Notification, m.Notification.user_id == user_id),
        (m.PointHistory, m.PointHistory.user_id == user_id),
        (m.Comment, or_(m.Comment.user_id == user_id, m.Comment.post_id.in_(posts))),
        (m.VolunteerComment, or_(m.VolunteerComment.user_id == user_id, m.VolunteerComment.volunteer_id.in_(volunteers))),
        (m.PostLike, or_(m.PostLike.user_id == user_id, m.PostLike.post_id.in_(posts))),
        (m.IssueHistory, m.IssueHistory.post_id.in_(posts)),
        (m.Report, or_(m.Report.user_id == user_id, m.Report.post_id.in_(posts))),
        (m.IssueFollow, or_(m.IssueFollow.user_id == user_id, m.IssueFollow.post_id.in_(posts))),
        (m.VolunteerCertification, or_(m.VolunteerCertification.user_id == user_id,
                                      m.VolunteerCertification.volunteer_id.in_(volunteers))),
        (m.VolunteerApplication, or_(m.VolunteerApplication.user_id == user_id,
                                    m.VolunteerApplication.volunteer_id.in_(volunteers))),
        (m.Volunteer, m.Volunteer.user_id == user_id),
        (m.Post, m.Post.user_id == user_id),
    ):
        db.query(model).filter(condition).delete(synchronize_session=False)
    db.query(m.PointLog).filter(m.PointLog.user_id == user_id).update({'user_id':None}, synchronize_session=False)
    db.query(m.User).filter_by(id=user_id).delete(synchronize_session='fetch')
    db.commit()
    delete_profile_image(profile_image)
    for image in post_images:
        delete_post_image(image)

    for image in certification_images:
        delete_certification_image(image)
