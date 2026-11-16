import { test, expect } from '@playwright/test';

for (const width of [320, 390, 768, 1440]) {
  test(`region persists, footer stays fixed and loading is bounded ${width}px`, async ({page, baseURL}, info) => {
    if (!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Local preview only');
    await page.setViewportSize({width,height:900});
    await page.addInitScript(()=>{if(!localStorage.getItem('token')) localStorage.setItem('token','synthetic-session');});
    const calls: URL[]=[];
    await page.route('**/*', async route=>{
      const url=new URL(route.request().url());
      if (url.origin===new URL(baseURL).origin) return route.continue();
      calls.push(url);
      const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type,x-browser-session,authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
      if(route.request().method()==='OPTIONS') return route.fulfill({status:204,headers});
      const data: Record<string,unknown>={
        '/users/me':{id:7,nickname:'테스트 주민',region_id:2,permissions:[],is_admin:false},
        '/regions':['기흥구','수지구','처인구'].map((name,i)=>({id:i+1,name:`경기도 용인시 ${name}`})),
        '/posts':{items:[],total_pages:1,current_page:1},'/volunteers':{items:[],total_pages:1},
        '/posts/hot':[], '/posts/my/notifications':[], '/missions/daily':{mission:null,verification:null},
        '/news':[], '/news/board':{items:[],edition_date:null,delayed:false},'/community/dragon-status':{current_dragon_point:0},
      };
      if(url.pathname==='/posts' || url.pathname==='/volunteers') await new Promise(resolve=>setTimeout(resolve,350));
      return route.fulfill({headers,json:data[url.pathname]??[]});
    });
    await page.goto('/posts');
    await expect(page.getByRole('heading',{name:'수지구 동네 소식'})).toBeVisible();
    await expect(page.getByRole('status').filter({hasText:'동네 소식을 불러오는 중입니다...'})).toBeVisible();
    expect((await page.locator('.content-loading').boundingBox())!.height).toBeGreaterThan(300);
    await page.getByRole('button',{name:'용인시 전체 보기'}).click();
    await page.goto('/volunteers');
    await expect(page.getByRole('heading',{name:'용인시 전체 지역 참여'})).toBeVisible();
    expect(calls.filter(url=>url.searchParams.get('post_type')==='ISSUE')).toHaveLength(0);
    await page.getByRole('button',{name:'지역 선택'}).click();
    await page.getByLabel('구',{exact:true}).selectOption('처인구');
    await page.getByRole('button',{name:'이 지역으로 보기'}).click();
    await page.reload();
    await expect(page.getByRole('heading',{name:'처인구 지역 참여'})).toBeVisible();
    await page.goto('/posts?tab=NEWS');
    await expect(page.getByRole('heading',{name:'처인구 동네 소식'})).toBeVisible();
    await expect.poll(()=>calls.filter(url=>url.pathname==='/news/board').length).toBe(1);
    expect(calls.find(url=>url.pathname==='/news/board')!.searchParams.get('district')).toBe('처인구');
    await page.goto('/');
    await expect(page.locator('.home-shell:visible > .home-intro > .home-badge')).toContainText('처인구');
    const home=(await page.locator('.home-shell:visible').boundingBox())!;
    for(const path of ['/','/posts','/volunteers','/support','/login']) {
      await page.goto(path);
      const footer=(await page.locator('.site-footer-name').boundingBox())!;
      expect(Math.abs(home.x-footer.x)).toBeLessThan(2);expect(Math.abs(home.width-footer.width)).toBeLessThan(2);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
    await page.goto('/volunteers');
    await page.getByRole('button',{name:'활동 등록',exact:true}).click();
    await expect.poll(()=>calls.filter(url=>url.searchParams.get('post_type')==='ISSUE').length).toBe(1);
    await page.screenshot({path:info.outputPath(`activity-${width}.png`)});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.reload();
    await expect(page.locator('.content-loading-row i').first()).toHaveCSS('animation-name','none');
  });
}
