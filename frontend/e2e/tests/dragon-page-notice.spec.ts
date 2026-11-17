import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1280]) {
  test(`page mascot hints, writing button and aligned titles ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem("token", "synthetic-pet-session"));
    await page.route("**/*", route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === new URL(baseURL).origin) return route.continue();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: {
        "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      } });
      let json: unknown = [];
      if (url.pathname === "/community/dragon-status") json = { current_dragon_point: 100 };
      else if (url.pathname === "/account/pet") json = { appearance: null };
      else if (url.pathname === "/users/me") json = { id: 7, is_admin: false, nickname: "시연 주민", region_id: 1, total_point: 0, is_phone_verified: true, is_residence_verified: true };
      else if (url.pathname === "/missions/daily") json = { mission: null, verification: null };
      else if (url.pathname === "/regions") json = [{ id: 1, name: "경기도 용인시 기흥구" }];
      else if (url.pathname === "/posts" || url.pathname === "/volunteers") json = { items: [], total_pages: 1, current_page: 1 };
      return route.fulfill({ json, headers: { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true" } });
    });
    await page.goto("/posts?tab=ISSUE");
    const writing = page.getByRole("button", { name: "글쓰기", exact: true });
    await expect(writing).toBeVisible();
    await expect(writing.locator("img,svg,.ui-icon")).toHaveCount(0);
    for (const [path, label] of [["/posts", "동네 소식"], ["/volunteers", "지역 참여"], ["/missions", "데일리 미션"], ["/shop", "포인트 상점"]]) {
      if (path !== "/posts") await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: label, exact: true }).click();
      const bubble = page.getByRole("img", { name: `${label} 안내` });
      await expect(bubble).toBeVisible();
      const title = page.locator("h1.service-title"); await expect(title).toBeVisible();
      const icon = (await title.locator(".service-title-art").boundingBox())!;
      const text = (await title.locator(":scope > span:last-child").boundingBox())!;
      expect(icon.width).toBe(width <= 600 ? (["/posts", "/volunteers"].includes(path) ? 36 : 48) : 56); expect(icon.height).toBe(icon.width);
      expect(Math.abs(icon.y + icon.height / 2 - text.y - text.height / 2)).toBeLessThanOrEqual(1);
      const balloon = (await bubble.boundingBox())!;
      expect(balloon.x).toBeGreaterThanOrEqual(0); expect(balloon.x + balloon.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`hint-${path.slice(1)}-${width}.png`) });
    }
    await expect(page.getByRole("img", { name: "포인트 상점 안내" })).toBeHidden({ timeout: 7000 });
    await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "동네 소식", exact: true }).click();
    await expect(page.getByRole("img", { name: "동네 소식 안내" })).toBeVisible();
    await page.getByRole("button", { name: "오늘의 뉴스", exact: true }).click();
    await expect(page.getByRole("button", { name: "글쓰기", exact: true })).toHaveCount(0);
    await page.addStyleTag({ content: "h1.service-title {font-size:40px !important}" });
    expect((await page.locator(".service-title .service-title-art").boundingBox())!.width).toBe(width <= 600 ? 36 : 56);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}
