"""One server-side submission window for hosts and participants (UTC in storage)."""
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException

REPORT_WINDOW = timedelta(days=7)


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def submission_window(activity, certification, now=None):
    now = now or utc_now()
    deadline = (certification.resubmission_deadline if certification else None) or activity.end_date + REPORT_WINDOW
    reason = None
    if certification and (certification.status == "APPROVED" or certification.reward_processed):
        reason = "승인된 보고서는 수정하거나 다시 제출할 수 없습니다."
    elif now < activity.end_date:
        reason = "활동 종료 후 보고서를 제출할 수 있습니다."
    elif now >= deadline:
        reason = "인증 기한이 지나 제출하거나 수정할 수 없습니다."
    return {
        "cert_deadline": deadline.replace(tzinfo=timezone.utc),
        "cert_can_submit": reason is None,
        "cert_block_reason": reason,
    }


def require_submission_window(activity, certification):
    window = submission_window(activity, certification)
    if not window["cert_can_submit"]:
        raise HTTPException(409, window["cert_block_reason"])

