import { browserFetch as fetch } from "@/app/lib/browser-request";
export function apiErrorMessage(data: unknown, fallback = "요청을 처리하지 못했습니다. 다시 시도해주세요.", status?: number): string {
  if (data && typeof data === "object") {
    const { detail, message } = data as { detail?: unknown; message?: unknown };
    if (Array.isArray(detail)) {
      const fields: Record<string, string> = { location: "발생 장소", observed_on: "발생·확인 날짜", affected: "영향받는 대상", desired_change: "원하는 변화", revision: "문제 정보" };
      for (const error of detail) {
        if (!error || typeof error !== "object") continue;
        if (error.type === "issue_future_date") return "발생·확인 날짜를 확인해 주세요. 오늘 이후 날짜는 선택할 수 없습니다.";
        if (error.type === "issue_brief_required") return "생활 의견의 장소와 발생·확인 날짜를 입력해 주세요.";
        if (error.type === "issue_brief_not_allowed") return "문제 정보는 생활 의견에만 입력할 수 있습니다.";
        const field = Array.isArray(error.loc) ? error.loc.at(-1) : undefined;
        if (typeof field === "string" && fields[field]) return `${fields[field]} 입력값을 확인해 주세요.`;
      }
    }
    if (detail === "Not authenticated" || detail === "Invalid authentication credentials") return "다시 로그인해주세요.";
    if (typeof detail === "string" && detail.trim()) return detail;
    if (typeof message === "string" && message.trim()) return message;
  }
  return ({ 401: "다시 로그인해주세요.", 403: "이 작업을 진행할 권한이 없습니다.", 404: "요청한 내용을 찾을 수 없습니다.", 413: "파일 크기를 줄여 다시 첨부해주세요.", 422: "입력 내용을 확인해주세요.", 429: "요청이 많습니다. 잠시 후 다시 시도해주세요." } as Record<number, string>)[status ?? 0]
    || (status && status >= 500 ? "서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요." : fallback);
}

export async function readApiError(response: Response, fallback?: string): Promise<string> {
  return apiErrorMessage(await response.json().catch(() => null), fallback, response.status);
}

let pendingCurrentUser: { token: string; request: Promise<Response> } | undefined;

// Share only simultaneous reads for the same token; never cache a role/identity result.
export function fetchCurrentUser(token: string): Promise<Response> {
  if (!pendingCurrentUser || pendingCurrentUser.token !== token) {
    const request = fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
    }).finally(() => {
      if (pendingCurrentUser?.request === request) pendingCurrentUser = undefined;
    });
    pendingCurrentUser = { token, request };
  }
  return pendingCurrentUser.request.then(response => response.clone());
}

export async function accountRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = localStorage.getItem("token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = path === "/users/me" && token && Object.keys(options).length === 0
      ? await fetchCurrentUser(token)
      : await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, { ...options, headers, signal: options.signal || AbortSignal.timeout(12000) });
  } catch { throw new Error("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && localStorage.getItem("token") === token) {
    localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed"));
    if (window.location.pathname !== "/login") window.location.replace("/login");
  }
  if (!response.ok) throw new Error(apiErrorMessage(data, undefined, response.status));
  return data as T;
}

// Existing screens show the complete list; request bounded DB pages without changing layout.
export async function readAllPages<T>(read: (page: number) => Promise<T[]>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await read(page);
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}
