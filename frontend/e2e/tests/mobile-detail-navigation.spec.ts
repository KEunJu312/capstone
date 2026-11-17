import { test, expect, type Page } from '@playwright/test';

async function fixture(page: Page, baseURL: string | undefined, account = 'resident', postType = 'GENERAL', verified = false) {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw Error('Local preview only');
  await page.addInitScript((loggedIn) => {
    if (loggedIn) localStorage.setItem('token', 'synthetic-mobile-review');
  }, account !== 'guest');
  const post = { id: 9, title: '모바일 상세 확인', content: '게시물 내용이 가운데 표시됩니다.', user_id: 7, is_owner: true, region_id: 1, post_type: postType, created_at: '2026-11-17T00:00:00Z', like_count: 0 };
  const activity = { ...post, title: '지역 활동 상세 확인', location: '용인시 공원', capacity: 0, expected_minutes: 30, reward_point: 150, reward_policy: 'TIME_V2', activity_type: 'COMMUNITY', service_category: 'ENVIRONMENT', start_date: '2026-11-17T00:00:00Z', end_date: '2030-11-17T08:00:00Z', status: 'RECRUITING' };
  const calls: URL[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL).origin) return route.continue();
    calls.push(url);
    const headers = { 'Access-Control-Allow-Origin': baseURL, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,x-browser-session,authorization', 'Access-Control-Allow-Methods': 'GET,OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const data: Record<string, unknown> = {
      '/users/me': { id: 7, nickname: '화면 점검', region_id: 1, is_admin: account === 'admin', permissions: [], residence_valid: verified, phone_verified_at: verified ? '2026-11-17T00:00:00Z' : null },
      '/regions': ['기흥구', '수지구', '처인구'].map((name, i) => ({ id: i + 1, name: `경기도 용인시 ${name}` })),
      '/regions/location': { district: '처인구' },
      '/posts': { items: [post], total_pages: 1, current_page: 1 },
      '/posts/9': post, '/posts/9/like/status': { liked: false, like_count: 0 }, '/posts/9/follow/status': { following: false, scrap_count: 0 },
      '/posts/9/workspace': { brief: null, can_edit: true, can_contribute: true, counts: { EXPERIENCE: 0, EVIDENCE: 0, ALTERNATIVE: 0, CONCERN: 0 }, participant_count: 0, total: 0, items: [], mine: [] },
      '/volunteers': { items: [activity], total_pages: 1, current_page: 1 },
      '/volunteers/9': activity, '/volunteers/9/status': { app_count: 0, is_applied: false },
      '/community/dragon-status': { current_dragon_point: 0 },
      '/missions/daily': { mission: null, verification: null },
      '/messages': { items: [], total: 0, current_page: 1, total_pages: 1 },
    };
    const json = url.pathname.endsWith('/comment-page') ? { items: [], total: 0, total_pages: 1, current_page: 1, page_size: 6 } : data[url.pathname] ?? [];
    return route.fulfill({ headers, json });
  });
  return calls;
}

for (const width of [320, 390, 600, 768, 1024, 1440]) for (const verified of [true, false]) {
  test(`detail spacing and return position match across boards ${width}px verified=${verified}`, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height: 850 });
    const positions: Record<string, number>[] = [];
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const [type, path, target] of [['GENERAL', '/posts/9', '/posts?tab=GENERAL'], ['ISSUE', '/posts/9', '/posts?tab=ISSUE'], ['COMMUNITY', '/volunteers/9', '/volunteers']]) {
      await page.unrouteAll({ behavior: 'wait' });
      await fixture(page, baseURL, 'resident', type, verified);
      await page.goto(path);
      await expect(page.locator('.detail-page-title')).toBeVisible();
      if (!verified) await expect(page.locator('.verification-notice')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const main = (await page.locator('.detail-navigation-layout > main').boundingBox())!;
      const panel = page.locator('article.post-detail-panel, article.activity-detail-panel');
      const box = (await panel.boundingBox())!;
      const padding = await panel.evaluate(node => {
        const style = getComputedStyle(node);
        return { paddingLeft: parseFloat(style.paddingLeft), paddingRight: parseFloat(style.paddingRight), paddingTop: parseFloat(style.paddingTop) };
      });
      const position: Record<string, number> = { x: main.x, y: main.y, width: main.width, panelX: box.x, panelY: box.y, panelWidth: box.width, ...padding };
      const link = page.getByRole('link', { name: '목록으로 돌아가기', includeHidden: true });
      await expect(link).toHaveAttribute('href', target);
      if (width >= 768) {
        const button = (await link.boundingBox())!;
        Object.assign(position, { buttonX: button.x, buttonY: button.y, buttonWidth: button.width });
      } else {
        await expect(link).toBeHidden();
      }
      positions.push(position);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`${type}-${width}.png`) });
    }
    for (const actual of positions.slice(1)) for (const key of Object.keys(positions[0])) {
      expect(Math.abs(actual[key] - positions[0][key]), `${key}: ${JSON.stringify(positions)}`).toBeLessThan(1);
    }
    expect(errors).toEqual([]);
  });
}

for (const width of [320, 390, 600, 768, 1440]) {
  test(`detail keeps full mobile width and desktop return link ${width}px`, async ({ page, baseURL }, info) => {
    await fixture(page, baseURL);
    await page.setViewportSize({ width, height: 850 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const [list, detail, title] of [['/posts', '/posts/9', '모바일 상세 확인'], ['/volunteers', '/volunteers/9', '지역 활동 상세 확인']]) {
      await page.goto(list);
      await page.goto(detail);
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      const rail = page.locator('.detail-return-rail');
      if (width < 768) {
        await expect(rail).toBeHidden();
        const layout = (await page.locator('.detail-navigation-layout').boundingBox())!;
        const main = (await page.locator('.detail-navigation-layout > main').boundingBox())!;
        expect(Math.abs(main.x - layout.x)).toBeLessThan(1);
        expect(Math.abs(main.width - layout.width)).toBeLessThan(1);
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`${list}$`));
        await page.goForward();
        await expect(page).toHaveURL(new RegExp(`${detail}$`));
        await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      } else {
        await expect(rail.getByRole('link', { name: '목록으로 돌아가기' })).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`${list.slice(1)}-${width}.png`) });
    }
    for (const [path, asset] of [['/messages', 'motions%2Fadult-wave-framed'], ['/notifications', 'adult-participate']]) {
      await page.goto(path);
      const image = page.locator('.service-title-art img');
      await expect(image).toBeVisible();
      await expect(image).toHaveAttribute('src', new RegExp(asset));
      await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    expect(errors).toEqual([]);
  });
}

for (const account of ['guest', 'resident', 'admin']) for (const width of [320, 390]) {
  test(`mobile menu distributes available width for ${account} at ${width}px`, async ({ page, baseURL }) => {
    await fixture(page, baseURL, account);
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/posts');
    const links = page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link');
    await expect(links).toHaveCount(account === 'admin' ? 5 : 4);
    const nav = (await page.locator('.nav-links').boundingBox())!;
    const first = (await links.first().boundingBox())!;
    const last = (await links.last().boundingBox())!;
    expect(Math.abs(first.x - nav.x)).toBeLessThan(2);
    if (account !== 'admin') expect(Math.abs(last.x + last.width - nav.x - nav.width)).toBeLessThan(2);
    await links.last().scrollIntoViewIfNeeded();
    await expect(links.last()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const width of [390, 1440]) {
  test(`browser location permission and coordinates at ${width}px (synthetic location)`, async ({ page, context, baseURL }) => {
    const calls = await fixture(page, baseURL);
    await page.setViewportSize({ width, height: 850 });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 37.2411, longitude: 127.1776, accuracy: 50 });
    await page.goto('/posts');
    await page.getByRole('button', { name: '현재 위치로 설정', exact: true }).click();
    await expect(page.getByRole('heading', { name: '처인구 동네 소식' })).toBeVisible();
    const query = calls.find(url => url.pathname === '/regions/location')!;
    expect(query.searchParams.get('latitude')).toBe('37.2411');
    expect(query.searchParams.get('longitude')).toBe('127.1776');
  });
}
