import { test, expect } from '@playwright/test';

for (const width of [320, 390, 1366, 1920]) {
  test(`admin layout and navigation ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw Error('Local preview only');
    await page.setViewportSize({ width, height: 900 });
    const member = { id: 7, nickname: '테스트 회원', email: 'test@example.test', role: 'RESIDENT', country: 'KR', login_provider: 'LOCAL', total_point: 0 };
    const cert = { cert_id: 1, volunteer_id: 12, volunteer_title: '동네 공원 정리', user_id: 7, user_nickname: member.nickname, user_email: member.email, can_view_member: true, is_report: true, content: '', image_url: '/uploads/reports/test.pdf', revision: 1, created_at: '2026-11-16T00:00:00Z' };
    await page.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === new URL(baseURL).origin) return route.continue();
      const headers = { 'Access-Control-Allow-Origin': baseURL, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,x-browser-session,authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname === '/uploads/test.png') return route.fulfill({ headers, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><rect width="400" height="240" fill="#d9e9ef"/><path d="M0 240 120 70 230 160 300 100 400 240" fill="#85ac9a"/><text x="200" y="220" text-anchor="middle" fill="#18394a" font-size="18">TEST IMAGE</text></svg>' });
      let json: unknown = [];
      if (url.pathname === '/users/me') json = { ...member, is_admin: true };
      if (url.pathname === '/community/dragon-status') json = { current_dragon_point: 0 };
      if (url.pathname === '/posts/admin/stats') json = { stats: { total_posts: 0, total_issues: 0, review: 0, participating: 0, resolved: 0 }, recent_issues: [] };
      if (url.pathname === '/admin/roles') json = { items: [], total: 0, roles: {} };
      if (url.pathname === '/admin/operations') json = { jobs: [], metrics: [] };
      if (url.pathname === '/admin/news/analytics') json = { items: [], total: 0 };
      if (url.pathname === '/missions/verifications') json = ['짧은 이름', '아주 긴 이름의 테스트 회원'].map((name, index) => ({ id: index + 1, user_id: 7, can_view_member: true, user_nickname: name, user_email: index ? 'very-long-test-member-address@example.test' : null, photo_url: '/uploads/test.png', status: 'PENDING', mission_title: '동네 환경 정리', submitted_at: '2026-11-16T00:00:00Z' }));
      if (url.pathname === '/users/admin/certifications') json = [cert, { ...cert, cert_id: 2, is_report: false }];
      if (url.pathname === '/users/admin/members') json = { items: [member], total: 1, page: 1 };
      if (url.pathname.startsWith('/users/admin/members/')) json = member;
      if (url.pathname === '/support/admin/tickets') json = [{id:1,title:'화면 정렬 문의',category:'BUG',status:'OPEN',nickname:'테스트 회원'}];
      if (url.pathname === '/support/tickets/1') json = {id:1,title:'화면 정렬 문의',content:'상세 확인',category:'BUG',status:'OPEN',nickname:'테스트 회원',replies:[]};
      return route.fulfill({ headers, json });
    });
    await page.goto('/login'); await page.evaluate(() => localStorage.setItem('token', 'synthetic-admin'));
    await page.goto('/admin/missions');
    const memberButtons = page.getByRole('button', { name: '회원 정보', exact: true });
    await expect(memberButtons).toHaveCount(2);
    const sizes = await memberButtons.evaluateAll(buttons => buttons.map(button => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height })));
    expect(sizes[0]).toEqual(sizes[1]); expect(sizes[0].width).toBe(112);
    await expect(page.getByRole('img', { name: '인증사진', exact: true }).first()).toHaveJSProperty('naturalWidth', 400);
    const missionHeader = await page.locator('.ui-hero').boundingBox();
    await expect(page.getByRole('link', { name: '이전', exact: true })).toHaveAttribute('href', '/admin');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`missions-${width}.png`), fullPage: true });
    await page.goto('/admin/certifications'); await expect(page.getByRole('button', { name: '보고서 다운로드 (PDF)' })).toBeVisible();
    const header = await page.locator('.ui-hero').boundingBox();
    expect(header!.x).toBe(missionHeader!.x); expect(header!.y).toBe(missionHeader!.y); expect(header!.width).toBe(missionHeader!.width);
    const tabs = page.getByRole('group', { name: '활동 인증 보기' });
    for (const name of [/주최자 결과 보고서/, /참여자 개별 인증/]) {
      await page.getByRole('button', { name }).click();
      const bounds = await tabs.boundingBox(); expect(bounds!.width).toBeLessThanOrEqual(360); expect(bounds!.height).toBeLessThanOrEqual(92);
      await expect(page.getByText('첨부한 보고서를 확인해 주세요.')).toHaveCount(0);
      await expect(page.getByRole('link', { name: /데일리 미션 심사|운영 도구/ })).toHaveCount(0);
    }
    expect(await page.getByRole('button', { name: '회원 정보', exact: true }).evaluate(button => button.getBoundingClientRect().width)).toBe(112);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`certifications-${width}.png`), fullPage: true });
    for (const path of ['/admin/users']) {
      await page.goto(path); await expect(page.getByRole('link', { name: '이전', exact: true })).toBeVisible();
      await page.getByRole('link', { name: '이전', exact: true }).click(); await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByRole('heading', { name: '관리자 통합 대시보드' })).toBeVisible();
    }
    await page.goto('/shop'); await expect(page.getByRole('heading',{name:'포인트 상점'})).toBeVisible();
    await expect(page.locator('main .account-back')).toHaveCount(0);
    await page.goto('/admin/support');
    await page.getByRole('button',{name:/화면 정렬 문의/}).click();
    await expect(page.getByRole('heading',{name:'화면 정렬 문의'})).toBeVisible();
    const back=page.locator('.account-back');await expect(back).toHaveCount(1);
    expect((await back.boundingBox())!.width).toBeLessThan(120);
    await expect(page.locator('main .service-title img')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:info.outputPath(`support-detail-${width}.png`),fullPage:true});
    await back.click();await expect(page.getByRole('button',{name:/화면 정렬 문의/})).toBeVisible();
    await back.click();await expect(page).toHaveURL(/\/admin$/);
    for(const path of ['/support','/support/notices','/support/contact']){
      await page.goto(path);await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('main .service-title img')).toHaveCount(0);
      expect((await page.locator('.account-back').boundingBox())!.width).toBeLessThan(120);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
    await page.goto('/admin/tools'); await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: '업무 권한 배정' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '수집 작업과 API 상태' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '지역 뉴스 반응 집계' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '내 운영 도구' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`dashboard-${width}.png`), fullPage: true });
  });
}
