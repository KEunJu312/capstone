export async function accountRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = localStorage.getItem("token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, { ...options, headers, signal: options.signal || AbortSignal.timeout(12000) });
  } catch { throw new Error("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed"));
    window.location.assign("/login");
  }
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "입력 내용을 확인한 후 다시 시도해 주세요.");
  return data as T;
}
