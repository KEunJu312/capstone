import { test, expect } from "@playwright/test";

const routes = ["/", "/posts", "/posts?tab=ISSUE", "/posts?tab=NEWS", "/volunteers", "/missions", "/shop", "/search?q=용인", "/support", "/support/notices", "/support/policies", "/support/contact", "/support/withdraw", "/login", "/signup", "/account/find-id", "/account/recovery", "/account/identity/callback", "/messages", "/notifications", "/mypage", "/admin", "/admin/tools", "/admin/missions", "/admin/support"];

for (const width of [390, 1366]) {
  test(`shared Astryx surfaces across 25 routes ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    test.setTimeout(180_000);
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("token", "synthetic-session-marker"));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL).origin && !url.pathname.startsWith("/api-fixture")) return route.continue();
      const path = url.pathname.replace("/api-fixture", "");
      const headers = { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const list = { items: [], total: 0, total_pages: 1, current_page: 1 };
      const fixtures: Record<string, unknown> = {
        "/users/me": { id: 7, nickname: "화면 점검", email: "layout@example.test", is_admin: true, role: "ADMIN", region_id: 1, total_point: 5000, is_phone_verified: true, is_residence_verified: true, created_at: "2026-11-01T00:00:00Z" },
        "/regions": [{ id: 1, name: "경기도 용인시 기흥구" }],
        "/community/dragon-status": { current_dragon_point: 150 },
        "/missions/daily": { mission: null, verification: null },
        "/account/verification-options": { phone_enabled: false, residence_enabled: false },
        "/posts": list, "/volunteers": list, "/messages": list,
        "/messages/unread-count": { unread_count: 0 },
        "/news/board": { items: [], delayed: false, edition_date: "2026-11-13" },
        "/admin/roles": { ...list, roles: {} },
        "/admin/operations": { jobs: [], metrics: [] },
        "/admin/news/analytics": list,
        "/posts/admin/stats": { stats: { total_posts: 0, total_issues: 0, review: 0, participating: 0, resolved: 0 }, recent_issues: [] },
      };
      return route.fulfill({ json: fixtures[path] ?? [], headers });
    });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const [index, route] of routes.entries()) {
      const response = await page.goto(route);
      expect(response?.status(), route).toBe(200);
      await page.waitForLoadState("networkidle");
      expect(errors, route).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
      expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--color-accent").trim()), route).toBe("#0866ff");
      expect(await page.locator("img").evaluateAll(images => images.filter(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth === 0).map(image => image.getAttribute("alt"))), route).toEqual([]);
      await page.screenshot({ path: info.outputPath(`surface-${index}-${width}.png`), fullPage: true });
    }
  });
}
