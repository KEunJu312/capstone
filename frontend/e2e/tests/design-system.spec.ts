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
      expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--color-accent").trim()), route).toBe("#2464c8");
      expect(await page.locator("img").evaluateAll(images => images.filter(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth === 0).map(image => image.getAttribute("alt"))), route).toEqual([]);
      for (const title of await page.locator('.service-title').all()) {
        if (!await title.locator('.service-title-art').count()) {
          expect(route.startsWith('/support') || route.startsWith('/admin') || route.startsWith('/account'), route).toBe(true);
          await expect(title.locator('> span:last-child')).toBeVisible();
          continue;
        }
        const art = await title.locator('.service-title-art').boundingBox();
        const text = await title.locator('> span:last-child').boundingBox();
        if (art && text) {
          if (width >= 1360 && (route === '/missions' || route === '/shop')) {
            expect(art.width, route).toBe(168);
            expect(art.x + art.width, route).toBeLessThan(text.x);
            expect(art.x, route).toBeGreaterThanOrEqual(0);
          } else {
            expect(Math.abs(art.y + art.height / 2 - text.y - text.height / 2), route).toBeLessThanOrEqual(1);
            expect(art.width, route).toBe(width <= 600 ? (route.startsWith('/posts') || route === '/volunteers' ? 36 : 48) : 56);
          }
        }
      }
      const sidebarArt = page.locator('.board-region-art');
      if (await sidebarArt.count()) {
        if (width >= 1360) {
          await expect(sidebarArt).toBeVisible();
          const art = (await sidebarArt.boundingBox())!;
          const region = (await page.locator('.board-region').boundingBox())!;
          const toggle = (await page.locator('.board-region > button').boundingBox())!;
          const heading = (await page.locator('.board-heading').boundingBox())!;
          expect(art.x, route).toBe(region.x);
          expect(art.y, route).toBeGreaterThan(toggle.y + toggle.height);
          expect(art.width, route).toBe(168);
          expect(art.x, route).toBeGreaterThanOrEqual(0);
          expect(art.x + art.width, route).toBeLessThan(heading.x);
          await expect(page.locator('.service-title-art')).toBeHidden();
        } else await expect(sidebarArt).toBeHidden();
      }
      const footer = page.getByRole('contentinfo', { name: '모여용 서비스 정보' });
      await expect(footer).toContainText('Amazon Web Services (AWS)');
      await expect(footer.getByRole('link')).toHaveCount(6);
      const footerBounds = (await footer.boundingBox())!;
      expect(footerBounds.y, route).toBeGreaterThan(100);
      if (route === "/") {
        const header = (await page.locator('.site-header-home').boundingBox())!;
        const brand = (await page.locator('.nav-brand').boundingBox())!;
        const account = (await page.locator('.nav-account').boundingBox())!;
        const search = (await page.locator('.nav-search').boundingBox())!;
        expect(Math.abs(brand.y + brand.height / 2 - account.y - account.height / 2)).toBeLessThanOrEqual(1);
        if (width > 600) expect(Math.abs(brand.y + brand.height / 2 - search.y - search.height / 2)).toBeLessThanOrEqual(1);
        expect(Math.abs(Math.min(brand.y, search.y) - header.y - (header.y + header.height - Math.max(brand.y + brand.height, search.y + search.height) - 1))).toBeLessThanOrEqual(1);
        await expect(page.locator('.home-welcome-mascot')).toBeVisible();
      }
      if (route === "/posts" || route === "/volunteers") await expect(page.locator('.mascot-empty img')).toBeVisible();
      await page.screenshot({ path: info.outputPath(`surface-${index}-${width}.png`), fullPage: true });
    }
    for (const [name, policy] of [['이용약관', 'terms'], ['개인정보처리방침', 'privacy'], ['운영 정책', 'operation'], ['위치기반서비스 이용약관', 'location']]) {
      await page.getByRole('contentinfo', { name: '모여용 서비스 정보' }).getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`policy=${policy}$`));
      await expect(page.locator('.support-article').first()).toBeVisible();
      await expect(page.locator('.policy-tabs button[aria-pressed="true"]')).toHaveCount(1);
    }
  });
}

for (const width of [390, 1280]) {
  test(`brand images and readable info/error/success feedback ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 900 });
    let attempts = 0;
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL).origin && !url.pathname.startsWith("/api-fixture")) return route.continue();
      const path = url.pathname.replace("/api-fixture", "");
      const headers = { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (path === "/auth/login") return ++attempts === 1
        ? route.fulfill({ status: 401, json: { message: "이메일 또는 비밀번호를 확인해 주세요." }, headers })
        : route.fulfill({ json: { access_token: "synthetic-session-marker" }, headers });
      const fixtures: Record<string, unknown> = {
        "/users/me": { id: 7, nickname: "화면 점검", is_admin: false, region_id: 1, total_point: 100 },
        "/regions": [{ id: 1, name: "경기도 용인시 기흥구" }],
        "/community/dragon-status": { current_dragon_point: 20 },
        "/missions/daily": { mission: null, verification: null },
        "/posts": { items: [], total_pages: 1 }, "/volunteers": { items: [], total_pages: 1 },
        "/messages/unread-count": { unread_count: 0 },
      };
      return route.fulfill({ json: fixtures[path] ?? [], headers });
    });
    async function readable(tone: string, message: string) {
      const toast = page.locator(`.ui-snackbar.feedback-${tone}`);
      await expect(toast).toContainText(message);
      await toast.hover();
      const ratio = await toast.evaluate(element => {
        const luminance = (color: string) => {
          const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
          return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        };
        const text = luminance(getComputedStyle(element.querySelector('p')!).color);
        const background = luminance(getComputedStyle(element).backgroundColor);
        return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
      });
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      const close = toast.getByRole("button", { name: "알림 닫기" });
      const bounds = (await close.boundingBox())!;
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`feedback-${tone}-${width}.png`) });
      await close.click();
    }
    await page.goto('/missions');
    await readable('info', '로그인이 필요한 서비스입니다.');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByPlaceholder('이메일 주소').fill('layout@example.test');
    await page.getByPlaceholder('비밀번호', { exact: true }).fill('Synthetic-password-1!');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await readable('error', '이메일 또는 비밀번호를 확인해 주세요.');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await readable('success', '로그인되었습니다.');
    await page.goto('/posts');
    const image = page.locator('h1 .service-title-art img');
    await expect(image).toHaveAttribute('src', /mascot.*discover/);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => Array.from(document.fonts).some(font => font.status === 'loaded'))).toBe(true);
  });
}
