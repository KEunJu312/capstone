import { render } from "@testing-library/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ToastProvider } from "./components/ToastContext";

export function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    clone: () => jsonResponse(data, status),
  } as Response;
}

export function renderWithToast(ui: React.ReactElement) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

export function setUserToken(
  payload: Record<string, string | number | boolean> = { sub: 7, region_id: 1 },
) {
  localStorage.setItem(
    "token",
    `header.${btoa(JSON.stringify(payload))}.signature`,
  );
}

export function emptyHomeResponses(url: string | URL | Request): Response {
  const path = String(url);
  if (path.includes("/news")) return jsonResponse([]);
  if (path.includes("/posts/hot")) return jsonResponse([]);
  if (path.includes("/posts")) {
    return jsonResponse({ items: [], total_pages: 1, current_page: 1 });
  }
  if (path.includes("/volunteers")) {
    return jsonResponse({ items: [], total_pages: 1 });
  }
  if (path.includes("/regions")) return jsonResponse([]);
  if (path.includes("/users/me/interests")) return jsonResponse({interests: [], analytics_opt_in: false, topics: {HOBBY: "취미·체험"}});
  if (path.includes("/community/me")) return jsonResponse({approved_activities:0, next_goal:1, notice:"참여 기록", followups:[], activities:[]});
  if (path.includes("/users/me")) return jsonResponse({ is_admin: false });
  if (path.includes("/missions/daily")) {
    return jsonResponse({ mission: null, verification: null });
  }
  return jsonResponse([]);
}

export function configureNavigation(pathname = "/", search = "") {
  const router = {
    bfcacheId: "",
    push: jest.fn(),
    replace: jest.fn(),
    refresh: jest.fn(),
    back: jest.fn(),
    forward: jest.fn(),
    prefetch: jest.fn(),
  };
  jest.mocked(useRouter).mockReturnValue(
    router as ReturnType<typeof useRouter>,
  );
  jest.mocked(usePathname).mockReturnValue(pathname);
  jest.mocked(useSearchParams).mockReturnValue(
    new URLSearchParams(search) as ReturnType<typeof useSearchParams>,
  );
  return router;
}
