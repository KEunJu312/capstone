import { test, expect } from "@playwright/test";

for (const width of [390, 1366]) {
  test(`compact board and explicit writing ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 768 });
    const posts = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, title: `공원 산책길과 동네 이야기 ${i+1}`, content: "주민들과 함께 나누는 소식입니다. 동네에서 겪은 일을 전합니다.", region_id: 1, region_name: "경기도 용인시 기흥구", post_type: "GENERAL", created_at: "2026-11-09T00:00:00Z", author_nickname: "우리 이웃", like_count: 3, comment_count: 2 }));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL).origin) return route.continue();
      const headers = { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      let json: unknown = [];
      if (url.pathname === "/regions") json = [{ id: 1, name: "경기도 용인시 기흥구" }];
      if (url.pathname === "/users/me") json = { id: 7, nickname: "우리 이웃", region_id: 1, is_phone_verified: true, is_residence_verified: true };
      if (url.pathname === "/posts") json = { items: posts, total_pages: 2, current_page: 1 };
      return route.fulfill({ json, headers });
    });
    await page.goto("/posts");
    await expect(page.locator(".board-post")).toHaveCount(10);
    expect(await page.locator(".board-post").first().evaluate(node => getComputedStyle(node).fontFamily)).toContain("sans-serif");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 1366) {
      const visible = await page.locator(".board-post").evaluateAll(rows => rows.filter(row => row.getBoundingClientRect().bottom <= innerHeight).length);
      expect(visible).toBeGreaterThanOrEqual(5);
    }
    await page.screenshot({ path: info.outputPath(`board-${width}.png`) });
    await expect(page.getByRole("link", { name: "글쓰기", exact: true })).toHaveAttribute("href", "/login");
    await page.evaluate(() => localStorage.setItem("token", "synthetic-session"));
    await page.reload();
    await page.getByRole("button", { name: "글쓰기", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "글쓰기", exact: true });
    await expect(dialog.getByLabel("제목", { exact: true })).toBeFocused();
    await dialog.getByLabel("제목", { exact: true }).fill("닫아도 남는 입력");
    await dialog.getByRole("button", { name: "닫기", exact: true }).first().click();
    await page.getByRole("button", { name: "글쓰기", exact: true }).click();
    await expect(dialog.getByLabel("제목", { exact: true })).toHaveValue("닫아도 남는 입력");
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`write-${width}.png`) });
    await dialog.getByRole("button", { name: "닫기", exact: true }).first().click();
    await page.getByRole("button", { name: "오늘의 뉴스", exact: true }).click();
    await expect(page.getByRole("button", { name: "글쓰기", exact: true })).toHaveCount(0);
  });
}
