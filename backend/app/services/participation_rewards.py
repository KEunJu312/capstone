"""Activity budgets and individual time rewards; old promises remain fixed."""
from datetime import timezone
from fastapi import HTTPException
from app.services.certification_policy import REPORT_WINDOW, utc_now


def points_for_minutes(minutes):
    return 150 if minutes >= 240 else 100 if minutes >= 120 else 50 if minutes >= 30 else 0


def approve_reward_plan(activity, approval, admin_id):
    if activity.start_date <= utc_now():
        raise HTTPException(409, "포인트 지급 승인은 활동 시작 전에 완료해야 합니다.")
    if approval.expected_minutes > (activity.end_date - activity.start_date).total_seconds() // 60:
        raise HTTPException(422, "예상 활동 시간은 등록한 활동 기간을 넘을 수 없습니다.")
    activity.activity_type = "OFFICIAL"
    activity.reward_policy = "TIME_V1"
    activity.expected_minutes = approval.expected_minutes
    activity.reward_point = points_for_minutes(approval.expected_minutes)
    # Capacity counts applicants; the host has a separate report and budget slot.
    activity.reward_budget = (activity.capacity + 1) * activity.reward_point
    activity.reward_spent = 0
    activity.reward_review_note = approval.review_note
    activity.reward_approved_by = admin_id
    activity.reward_approved_at = utc_now()


def validate_activity_time(activity, start, end, breaks):
    if start is None or end is None or start.tzinfo is None or end.tzinfo is None:
        raise HTTPException(422, "실제 활동 시작·종료 시각을 시간대와 함께 입력해 주세요.")
    start, end = (value.astimezone(timezone.utc).replace(tzinfo=None) for value in (start, end))
    elapsed = int((end - start).total_seconds() // 60)
    if start < activity.start_date or end > activity.end_date or end > utc_now() or elapsed <= 0:
        raise HTTPException(422, "실제 참여 시간은 활동 기간 안이어야 하며 종료 시각은 시작 이후여야 합니다.")
    if breaks < 0 or breaks >= elapsed or elapsed - breaks > 480 or elapsed > 1440:
        raise HTTPException(422, "휴게시간을 제외한 참여 시간은 1분~8시간, 한 번의 참여 구간은 24시간 이내로 입력해 주세요.")
    return start, end


def participation_minutes(cert):
    if not cert or not cert.activity_started_at or not cert.activity_ended_at:
        return None
    return int((cert.activity_ended_at - cert.activity_started_at).total_seconds() // 60) - cert.break_minutes


def volunteer_reward_amount(activity, certification=None):
    if activity is None:
        raise ValueError("활동을 찾을 수 없습니다.")
    if activity.activity_type != "OFFICIAL":
        return 0
    if activity.reward_point is None or not 0 <= activity.reward_point <= 1000000000:
        raise ValueError("활동 보상 설정을 확인해 주세요.")
    if getattr(activity, "reward_policy", "LEGACY") == "TIME_V1" and certification is not None:
        minutes = participation_minutes(certification)
        if minutes is None:
            raise ValueError("실제 참여 시간이 없는 보고서는 보완 후 심사해 주세요.")
        return min(activity.reward_point, points_for_minutes(minutes))
    return activity.reward_point


def budget_summary(activity, open_review):
    settled = utc_now() >= activity.end_date + REPORT_WINDOW and not open_review
    unused = max(0, activity.reward_budget - activity.reward_spent)
    return {"reserved": 0 if settled else unused, "released": unused if settled else 0, "settled": settled}


def report_reward_fields(activity, cert):
    def iso(value):
        return value.replace(tzinfo=timezone.utc) if value else None
    return {"reward_policy": activity.reward_policy, "reward_point": activity.reward_point,
            "expected_minutes": activity.expected_minutes,
            "activity_started_at": iso(cert.activity_started_at) if cert else None,
            "activity_ended_at": iso(cert.activity_ended_at) if cert else None,
            "break_minutes": cert.break_minutes if cert else 0,
            "activity_minutes": participation_minutes(cert),
            "awarded_points": cert.awarded_points if cert else None}
