import axios, { type AxiosRequestConfig } from "axios";

function isApi(input: string): boolean {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) return false;
  try {
    const url = new URL(input, typeof window === "undefined" ? base : window.location.origin);
    const api = new URL(base);
    return url.origin === api.origin && (url.pathname === api.pathname || url.pathname.startsWith(api.pathname.replace(/\/$/, "") + "/"));
  } catch { return false; }
}

function browserHeaders(source?: HeadersInit): Record<string, string> {
  const headers = new Headers(source);
  // Browser credentials live only in the API's HttpOnly cookie, never in JS.
  headers.delete("Authorization");
  headers.set("X-Browser-Session", "1");
  return Object.fromEntries(headers.entries());
}

export function browserFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = typeof Request !== "undefined" && input instanceof Request ? input.url : String(input);
  if (!isApi(url)) return globalThis.fetch(input, init);
  return globalThis.fetch(input, { ...init, credentials: "include", headers: browserHeaders(init.headers || (typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined)) });
}

function options(url: string, config: AxiosRequestConfig = {}): AxiosRequestConfig {
  if (!isApi(url)) return config;
  return { ...config, withCredentials: true, headers: browserHeaders(config.headers as HeadersInit) };
}

export const browserAxios = {
  isAxiosError: axios.isAxiosError,
  get: <T = unknown>(url: string, config?: AxiosRequestConfig) => axios.get<T>(url, options(url, config)),
  post: <T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig) => axios.post<T>(url, data, options(url, config)),
  put: <T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig) => axios.put<T>(url, data, options(url, config)),
  delete: <T = unknown>(url: string, config?: AxiosRequestConfig) => axios.delete<T>(url, options(url, config)),
};
