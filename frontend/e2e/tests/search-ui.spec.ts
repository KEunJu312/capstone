import { test, expect, type Page } from '@playwright/test';

async function fixture(page: Page, baseURL: string | undefined) {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw Error('Local preview only');
  await page.addInitScript(() => localStorage.setItem('token', 'synthetic-search-ui'));
  const calls: URL[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL).origin) return route.continue();
    calls.push(url);
    const headers = { 'Access-Control-Allow-Origin': baseURL, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,x-browser-session,authorization', 'Access-Control-Allow-Methods': 'GET,OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const data: Record<string, unknown> = {
      '/users/me': { id: 7, nickname: '화면 확인', is_admin: true, role: 'ADMIN', residence_valid: true, phone_verified_at: '2026-11-17T00:00:00Z', total_point: 0 },
      '/community/dragon-status': { current_dragon_point: 0 },
      '/regions': [{ id: 1, name: '경기도 용인시 기흥구' }],
      '/posts': { items: [], total_pages: 1, current_page: 1 },
      '/volunteers': { items: [], total_pages: 1, current_page: 1 },
      '/news': { items: [] },
      '/missions/daily': { mission: null, verification: null },
      '/users/admin/members': { items: [], total: 0, page: 1 },
    };
    return route.fulfill({ headers, json: data[url.pathname] ?? [] });
  });
  return calls;
}

async function checkInputs(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const inputs = page.locator('input.site-search-input:visible');
  expect(await inputs.count()).toBeGreaterThan(0);
  for (const input of await inputs.all()) {
    await input.focus();
    const metrics = await input.evaluate(node => {
      const el = node as HTMLInputElement, css = getComputedStyle(el);
      const context = document.createElement('canvas').getContext('2d')!;
      context.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const textWidth = context.measureText(el.placeholder).width;
      return { bg: css.backgroundColor, outline: css.outlineStyle, shadow: css.boxShadow,
        font: parseFloat(css.fontSize), textWidth,
        available: el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - (el.type === 'search' ? 20 : 0) };
    });
    expect(metrics.bg).toBe('rgb(255, 255, 255)');
    expect(metrics.outline).toBe('none');
    expect(metrics.font).toBeGreaterThanOrEqual(16);
    expect(metrics.textWidth).toBeLessThanOrEqual(metrics.available);
    // A neutral inset focus indicator remains visible for keyboard users.
    const ring = await input.evaluate(node => getComputedStyle(node.closest('.nav-search') ?? node).boxShadow);
    expect(ring).toContain('rgb(75, 85, 99)');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [320, 390, 768, 1440]) test(`all search fields fit and keep accessible neutral focus ${width}px`, async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const calls = await fixture(page, baseURL);
  for (const path of ['/', '/search', '/posts', '/volunteers', '/shop', '/admin/users']) {
    await page.goto(path);
    await expect(page.locator('input.site-search-input').first()).toBeVisible();
    await checkInputs(page);
    if (path === '/volunteers') {
      await page.getByRole('button', { name: '활동 등록', exact: true }).click();
      await expect(page.getByLabel('생활 의견 검색', { exact: true })).toBeVisible();
      await expect(page.getByText('활동 시작 전 관리자 검토를 통해 포인트 지급 대상으로 승인될 수 있습니다.')).toHaveCount(0);
      await checkInputs(page);
      await page.getByLabel('생활 의견 검색', { exact: true }).fill('공원');
      await expect.poll(() => calls.some(url => url.pathname === '/posts' && url.searchParams.get('search') === '공원')).toBe(true);
      await page.getByLabel('생활 의견 검색', { exact: true }).clear();
      await page.getByLabel('생활 의견 검색', { exact: true }).evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 220));
      await page.screenshot({ path: info.outputPath(`activity-search-${width}.png`) });
    }
    if (path === '/posts') {
      await page.getByRole('button', { name: '오늘의 뉴스', exact: true }).click();
      await checkInputs(page);
    }
    if (path === '/search') {
      await page.locator('#search-query').fill('공원');
      await page.locator('#search-query').press('Enter');
      await expect(page).toHaveURL(/\/search\?q=/);
      await expect(page.locator('#search-query')).toHaveValue('공원');
    }
  }
});
