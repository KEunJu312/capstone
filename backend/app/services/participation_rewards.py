"""The reward promised by an administrator-managed activity, before approval."""


def volunteer_reward_amount(activity):
    if activity is None:
        raise ValueError("활동을 찾을 수 없습니다.")
    if activity.activity_type != "OFFICIAL":
        return 0
    if activity.reward_point is None or not 0 <= activity.reward_point <= 1000000000:
        raise ValueError("활동 보상 설정을 확인해 주세요.")
    return activity.reward_point
