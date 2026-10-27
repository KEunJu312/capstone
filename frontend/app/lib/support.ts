export const inquiryCategories = [
  ["ACCOUNT", "계정·로그인·본인인증"], ["POSTS", "게시물·댓글·커뮤니티"], ["ACTIVITY", "지역 참여·봉사 인증"],
  ["POINTS", "포인트 적립·차감"], ["COUPON", "쿠폰·상점"], ["LOCATION", "위치·지역 설정"], ["BUG", "오류·접속·화면"], ["OTHER", "기타·개선 제안"],
] as const;
export type Ticket = { id: number; title: string; content: string; category: string; status: string; unread: boolean; nickname?: string; created_at: string; updated_at: string; replies?: { id: number; content: string; created_at: string }[] };
export const ticketStatus = (value: string) => value === "ANSWERED" ? "답변 완료" : value === "REVIEWING" ? "확인 중" : "접수 완료";
