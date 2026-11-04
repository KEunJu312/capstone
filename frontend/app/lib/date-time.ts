// Legacy API timestamps without an offset represent UTC, not the browser's local time.
export function formatApiDateTime(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "날짜 정보 없음";
  const timestamp = value.trim();
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp) ? timestamp : `${timestamp}Z`);
  return Number.isNaN(date.getTime()) ? "날짜 정보 없음" : date.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}
