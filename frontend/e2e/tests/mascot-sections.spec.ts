import { test, expect } from '@playwright/test';

for (const width of [320, 390, 1366, 1920]) {
  test(`section mascot placement and profile fallback ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw Error('Local preview only');
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('token', 'synthetic-mascot-session'));
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === new URL(baseURL).origin) return route.continue();
      const headers = { 'Access-Control-Allow-Origin': baseURL, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,x-browser-session,authorization', 'Access-Control-Allow-Methods': 'GET,OPTIONS' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const fixtures: Record<string, unknown> = {
        '/users/me': { id: 7, nickname: '테스트 이웃', email: 'mascot@example.test', is_admin: false, role: 'RESIDENT', region_id: 1, total_point: 100, is_phone_verified: true, is_residence_verified: true },
        '/regions': [{ id: 1, name: '경기도 용인시 기흥구' }],
        '/community/dragon-status': { current_dragon_point: 0 },
        '/missions/daily': { mission: { id: 1, title: '동네 환경 정리', description: '활동 후 사진으로 인증합니다.', reward_points: 100, mission_date: '2026-11-16' }, verification: null },
        '/account/verification-options': { phone_enabled: false, residence_enabled: false },
        '/messages/unread-count': { unread_count: 0 },
        '/posts': { items: [], total_pages: 1, current_page: 1 },
        '/volunteers': { items: [], total_pages: 1, current_page: 1 },
        '/news/board': { items: [], edition_date: '2026-11-16', delayed: false },
      };
      return route.fulfill({ json: fixtures[url.pathname] ?? [], headers });
    });
    for (const [path, asset] of [
      ['/posts', 'discover'], ['/posts?tab=ISSUE', 'discover'], ['/posts?tab=NEWS', 'discover'],
      ['/volunteers', 'participate'], ['/missions', 'mission'], ['/shop', 'shop'],
    ]) {
      await page.goto(path);
      const heading = page.locator('h1.service-title'); await expect(heading).toBeVisible();
      const mascot = page.locator(`img[src*="adult-${asset}.webp"]:visible`).first(); await expect(mascot).toBeVisible();
      await expect.poll(() => mascot.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      const box = await mascot.boundingBox(), title = await heading.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      if (width >= 1360) { expect(box!.width).toBe(168); expect(box!.x + box!.width).toBeLessThan(title!.x); }
      else { expect(box!.width).toBeLessThanOrEqual(56); expect(box!.y).toBeGreaterThanOrEqual(title!.y - 1); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (!path.includes('?')) await page.screenshot({ path: info.outputPath(`${asset}-${width}.png`) });
    }
    await page.goto('/mypage');
    const heading = page.getByRole('heading', { level: 1, name: '마이페이지' }); await expect(heading).toBeVisible();
    await expect(heading.locator('svg.lucide-user-round')).toHaveCount(1); await expect(heading.locator('img')).toHaveCount(0);
    const avatar = page.locator('.mypage-avatar img[src*="profile-borderless.png"]').first();
    await expect(avatar).toBeVisible(); await expect.poll(() => avatar.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const frame=avatar.locator('..'), outer=frame.locator('..');
    expect((await frame.boundingBox())!.width).toBe((await outer.boundingBox())!.width);
    expect(await frame.evaluate(el=>getComputedStyle(el).overflow)).toBe('hidden');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`profile-${width}.png`) });
    expect(errors).toEqual([]);
  });
}
