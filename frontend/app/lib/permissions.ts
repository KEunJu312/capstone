export type StaffInfo = { is_admin?: boolean; role?: string; permissions?: string[] };
export function can(user: StaffInfo | null | undefined, permission: string) {
  return user?.is_admin === true || user?.permissions?.includes(permission) === true;
}
export const roleNames: Record<string, string> = { RESIDENT: "주민", MODERATOR: "생활 의견 운영", COORDINATOR: "활동 운영", SUPPORT: "고객 지원", ANALYST: "통계 조회", SHOP_MANAGER: "상점 운영", ADMIN: "최고 관리자" };
