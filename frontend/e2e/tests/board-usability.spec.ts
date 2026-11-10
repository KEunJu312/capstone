import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1280, 1366]) {
  test(`compact board and explicit writing ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 768 });
    const posts = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, title: `공원 산책길과 동네 이야기 ${i+1}`, content: "주민들과 함께 나누는 소식입니다. 동네에서 겪은 일을 전합니다.", region_id: 1, region_name: "경기도 용인시 기흥구", post_type: "GENERAL", created_at: "2026-11-09T00:00:00Z", author_nickname: "우리 이웃", like_count: 3, comment_count: 2 }));
    const activities = posts.map(p => ({...p, title: `이웃과 함께하는 공원 정리 ${p.id}`, location:"기흥 호수공원", capacity:10, app_count:3, activity_type:p.id % 2 ? "COMMUNITY" : "OFFICIAL", service_category:"ENVIRONMENT", reward_point:30, status:"RECRUITING", start_date:"2026-11-10T00:00:00", end_date:"2099-11-12T00:00:00"}));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL).origin && !url.pathname.startsWith("/api-fixture")) return route.continue();
      url.pathname = url.pathname.replace(/^\/api-fixture/, "");
      const headers = { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      let json: unknown = [];
      if (url.pathname === "/regions") json = [{ id: 1, name: "경기도 용인시 기흥구" }, { id: 2, name: "경기도 용인시 수지구" }];
      if (url.pathname === "/users/me") json = { id: 7, nickname: "우리 이웃", region_id: 1, phone_verified_at: "2026-11-01T00:00:00Z", residence_valid: true };
      if (url.pathname === "/posts") json = { items: posts, total_pages: 2, current_page: 1 };
      if (url.pathname === "/news/board") json = {items: posts.filter(p=>p.title.includes(url.searchParams.get('search') || '')).map(p=>({...p,region:'용인시',description:p.content,published_at:p.created_at,link:'https://example.test/news',source:'example.test'})),edition_date:'2026-11-09',delayed:false};
      if (url.pathname === "/volunteers") json = { items: activities, total_pages: 2, current_page: 1 };
      return route.fulfill({ json, headers });
    });
    await page.goto("/posts");
    await expect(page.locator(".board-post")).toHaveCount(10);
    // Compare all tabs with the original content-sized button, including a wrapping city title.
    const write = page.getByRole("link", {name:"글쓰기", exact:true});
    const writingBox = await write.boundingBox();
    expect(writingBox!.height).toBeLessThanOrEqual(48);
    expect(await write.evaluate(node => getComputedStyle(node.parentElement!).display)).toBe("flex");
    const tabsTop = (await page.getByRole("button", {name:"동네 이야기", exact:true}).boundingBox())!.y;
    await page.getByRole("button", {name:"오늘의 뉴스", exact:true}).click();
    await expect(page.getByRole("link", {name:"글쓰기", exact:true})).toHaveCount(0);
    await expect(page.getByRole("button", {name:"글쓰기", exact:true})).toHaveCount(0);
    expect((await page.getByRole("button", {name:"동네 이야기", exact:true}).boundingBox())!.y).toBe(tabsTop);
    await page.getByRole("button", {name:"생활 의견", exact:true}).click();
    expect((await page.getByRole("button", {name:"동네 이야기", exact:true}).boundingBox())!.y).toBe(tabsTop);
    await page.getByRole("button", {name:"동네 이야기", exact:true}).click();
    expect(await page.locator(".board-post").first().evaluate(node => getComputedStyle(node).fontFamily)).toContain("sans-serif");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const metadata = await page.locator('.board-post .post-preview-meta').first().locator(':scope > *').evaluateAll(nodes => nodes.map(node => ({top:node.getBoundingClientRect().top, size:getComputedStyle(node).fontSize, height:node.getBoundingClientRect().height})));
    expect(new Set(metadata.map(item => item.size)).size).toBe(1);
    expect(Math.max(...metadata.map(item => item.top)) - Math.min(...metadata.map(item => item.top))).toBeLessThanOrEqual(1);
    expect(await page.locator('.nav-links').evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    expect(await page.locator('.nav-account').evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    expect(await page.getByRole('heading',{level:1}).evaluate(node=>getComputedStyle(node).fontSize)).toBe(width <= 600 ? '20px' : '22px');
    const region = page.getByRole('complementary', {name:'조회 지역 설정'});
    const regionBox = await region.boundingBox(), mainBox = await page.locator('.posts-page').boundingBox();
    expect(regionBox!.x).toBeGreaterThanOrEqual(0);
    if (width >= 1360) expect(regionBox!.x + regionBox!.width).toBeLessThan(mainBox!.x + 16);
    else expect(regionBox!.x).toBeGreaterThanOrEqual(mainBox!.x);
    if (width === 1366) {
      const visible = await page.locator(".board-post").evaluateAll(rows => rows.filter(row => row.getBoundingClientRect().bottom <= innerHeight).length);
      expect(visible).toBeGreaterThanOrEqual(5);
    }
    await page.screenshot({ path: info.outputPath(`board-${width}.png`) });
    await region.getByRole('button',{name:'지역 선택',exact:true}).click();
    await page.getByRole('combobox',{name:'구',exact:true}).selectOption('수지구');
    await page.getByRole('button',{name:'이 지역으로 보기',exact:true}).click();
    await expect(page.getByRole('heading',{level:1})).toHaveText('수지구 동네 소식');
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
    const loggedTabsTop = (await page.getByRole("button", {name:"동네 이야기", exact:true}).boundingBox())!.y;
    await page.getByRole("button", { name: "오늘의 뉴스", exact: true }).click();
    expect((await page.getByRole("button", {name:"동네 이야기", exact:true}).boundingBox())!.y).toBe(loggedTabsTop);
    await expect(page.getByRole("button", { name: "글쓰기", exact: true })).toHaveCount(0);
    await expect(page.locator('.news-card')).toHaveCount(10);
    await page.getByRole('textbox',{name:'뉴스 검색',exact:true}).fill('이야기 2');
    await page.getByRole('button',{name:'검색',exact:true}).click();
    await expect(page.locator('.news-card')).toHaveCount(1);
    await expect(page.locator('.news-card')).toContainText('이야기 2');
    await page.getByRole('textbox',{name:'뉴스 검색',exact:true}).fill('없는 검색어');
    await page.getByRole('button',{name:'검색',exact:true}).click();
    await expect(page.getByText('검색 결과가 없습니다. 다른 검색어로 찾아보세요.')).toBeVisible();
    await page.getByRole('textbox',{name:'뉴스 검색',exact:true}).fill('');
    await page.getByRole('button',{name:'검색',exact:true}).click();
    await expect(page.locator('.news-card')).toHaveCount(10);
    await page.goto('/volunteers');
    await expect(page.locator('.activity-card')).toHaveCount(10);
    await expect(page.locator('.activity-card').first().getByRole('link',{name:/상세 보기/})).toHaveAttribute('href','/volunteers/1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if(width === 1366) {
      const cards = await page.locator('.activity-card').evaluateAll(rows=>rows.slice(0,2).map(row=>({top:row.getBoundingClientRect().top,left:row.getBoundingClientRect().left,background:getComputedStyle(row).backgroundColor})));
      expect(cards[0].top).toBe(cards[1].top);
      expect(cards[1].left).toBeGreaterThan(cards[0].left);
      expect(cards[0].background).not.toBe(cards[1].background);
      expect(await page.locator('.site-header').evaluate(node=>node.getBoundingClientRect().height)).toBeLessThanOrEqual(66);
    }
    await page.screenshot({path:info.outputPath(`activities-${width}.png`)});
    await page.getByRole('button',{name:'활동 등록',exact:true}).click();
    await page.getByPlaceholder('같이 할 활동의 제목을 적어주세요.').fill('입력 유지 확인');
    await page.getByRole('button',{name:'활동 등록 닫기',exact:true}).click();
    await page.getByRole('button',{name:'활동 등록',exact:true}).click();
    await expect(page.getByPlaceholder('같이 할 활동의 제목을 적어주세요.')).toHaveValue('입력 유지 확인');
  });
}
