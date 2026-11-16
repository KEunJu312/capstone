import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1366]) {
  test(`login branding and admin member lookup ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 850 });
    const people = [{ id: 11, nickname: "일반 가입 주민", email: "resident-with-a-long-address@example.test", login_provider: "LOCAL", phone_number: "+821012345678", region_name: "경기도 용인시 기흥구", country: "KR", role: "RESIDENT", total_point: 1234, created_at: "2026-11-16T00:00:00Z", email_verified: true, phone_verified: true, residence_valid: true }, { id: 12, nickname: "소셜 주민", email: "social@example.test", email_from_social: true, login_provider: "NAVER", phone_number: null, region_name: "경기도 용인시 수지구", country: "KR", role: "RESIDENT", total_point: 0, created_at: null, email_verified: false, phone_verified: false, residence_valid: false }];
    let fail = false;
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL).origin) return route.continue();
      const headers = { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      let json: unknown = [];
      if (url.pathname === "/users/me") json = { id: 1, is_admin: true, role: "ADMIN" };
      if (url.pathname === "/community/dragon-status") json = { current_dragon_point: 150 };
      if (url.pathname === "/users/admin/members") {
        if (fail) return route.fulfill({ status: 503, json: { detail: "일시적인 조회 오류" }, headers });
        const items = people.filter(person => person.nickname.includes(url.searchParams.get("search") || ""));
        json = { items, total: items.length, page: 1 };
      }
      return route.fulfill({ json, headers });
    });
    await page.goto("/login");
    const logo = page.locator(".auth-login .nav-brand:visible");
    await expect(logo).toHaveCount(1);
    await expect(logo.locator("img")).toHaveCount(2);
    for (const name of ["mascot", "wordmark"]) {
      const image = logo.locator(`.nav-brand-${name}`);
      await expect(image).toHaveAttribute("src", new RegExp(`moyeoyong-${name}`));
      expect(await image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    }
    expect((await logo.locator("img").first().boundingBox())!.height).toBe((await logo.locator("img").last().boundingBox())!.height);
    await page.screenshot({ path: info.outputPath(`login-${width}.png`) });
    await page.evaluate(() => localStorage.setItem("token", "synthetic-admin"));
    await page.goto("/admin/users");
    await page.getByRole("button", { name: /일반 가입 주민/ }).click();
    const detail = page.getByRole("dialog", { name: "회원 상세 정보" });
    await expect(detail.getByText("+821012345678", { exact: true })).toBeVisible();
    await expect(detail.getByText("1,234P")).toBeVisible();
    expect(await detail.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await detail.screenshot({ path: info.outputPath(`member-${width}.png`) });
    await page.keyboard.press("Escape");
    await page.getByRole("textbox", { name: "닉네임 또는 이메일" }).fill("소셜");
    await page.getByRole("button", { name: "검색", exact: true }).click();
    await expect(page.getByRole("button", { name: /일반 가입 주민/ })).toHaveCount(0);
    await page.getByRole("button", { name: /소셜 주민/ }).click();
    await expect(detail.getByText("네이버", { exact: true })).toBeVisible();
    await expect(detail.getByText("미등록", { exact: true })).toHaveCount(2);
    await expect(detail.getByText("social@example.test", { exact: true })).toBeVisible();
    await expect(detail.getByText("소셜 계정에서 제공", { exact: true })).toBeVisible();
    await detail.screenshot({ path: info.outputPath(`social-member-${width}.png`) });
    await page.keyboard.press("Escape");
    fail = true;
    await page.getByRole("button", { name: "검색", exact: true }).click();
    await expect(page.locator(".admin-members [role=alert]")).toContainText("일시적인 조회 오류");
    await expect(page.locator(".admin-member-row")).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await expect(page.getByRole("button", { name: /소셜 주민/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
