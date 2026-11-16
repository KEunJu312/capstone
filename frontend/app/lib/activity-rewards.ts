export const pointsForMinutes = (minutes: number) => minutes >= 240 ? 150 : minutes >= 120 ? 100 : minutes >= 30 ? 50 : 0;
export type ActivityRewardReport = {
  reward_policy?: string; reward_point?: number; expected_minutes?: number | null;
  activity_started_at?: string | null; activity_ended_at?: string | null;
  break_minutes?: number; awarded_points?: number | null;
};
export const rewardLabel = (activity: { reward_policy?: string; reward_point: number }) =>
  activity.reward_policy === "TIME_V2" ? "실제 참여 시간에 따라 최대 150P" : activity.reward_policy === "TIME_V1" ? `참여 시간에 따라 최대 ${activity.reward_point}P` : `${activity.reward_point}P 지급`;
