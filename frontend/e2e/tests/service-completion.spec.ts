import { test, expect } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`regional news feedback and optional interests ${width}px (synthetic API)`, async ({page, baseURL}, info) => {
    if (!baseURL || !["localhost","127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({width,height:900});
    await page.addInitScript(() => localStorage.setItem("token","synthetic-session-marker"));
    let reaction: string | null = null;
    let isAdmin = false;
    let preferences = {interests:[] as string[],analytics_opt_in:false,topics:{HOBBY:"취미·체험",GREEN:"산책·환경"}};
    await page.route("**/api-fixture/**", async route => {
      const request=route.request(), path=new URL(request.url()).pathname.replace('/api-fixture','');
      let json: any = [];
      if (path === '/users/me') json={id:7,is_admin:isAdmin,role:isAdmin ? 'ADMIN' : 'RESIDENT',permissions:[],region_id:1};
      else if (path === '/admin/roles') json={items:[{id:7,nickname:'시연 운영자',role:'ADMIN'}],total:1,roles:{RESIDENT:[]}};
      else if (path === '/admin/operations') json={jobs:[{id:1,kind:'NEWS',status:'SUCCEEDED',attempts:1,result_count:80,error_code:null}],metrics:[{method:'GET',route:'/posts/{post_id}/workspace/submissions',status:200,count:3,average_ms:12,max_ms:20}]};
      else if (path === '/admin/regional-interests') json={minimum_sample:20,notice:'선택 동의한 참여자 표본입니다.',items:[]};
      else if (path === '/regions') json=[{id:1,name:'경기도 용인시 기흥구'}];
      else if (path === '/news') json=[{id:1,title:'동네 전시와 산책 소식',link:'https://example.test/article',region:'경기도 용인시 기흥구',reaction}];
      else if (path === '/news/1/reaction') { reaction=request.method()==='DELETE' ? null : request.postDataJSON().reaction; json={reaction}; }
      else if (path === '/users/me/interests') { if(request.method()==='PUT') preferences={...preferences,...request.postDataJSON()}; json=preferences; }
      else if (path === '/community/me') json={approved_activities:3,next_goal:10,notice:'쉬어도 누적 참여는 줄어들지 않아요.',followups:[{id:1,title:'공원 입구 다시 보기',due_on:'2026-11-03'}],activities:[]};
      else if (path === '/community/dragon-status') json={current_dragon_point:150};
      else if (path === '/missions/daily') json={mission:null,verification:null};
      else if (path === '/posts' || path === '/volunteers') json={items:[],total_pages:1,current_page:1};
      return route.fulfill({json});
    });
    const errors: string[]=[]; page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await expect(page.getByRole('heading',{name:'오늘 동네 한 바퀴'})).toBeVisible();
    await expect(page.getByText('승인된 참여 3회')).toBeVisible();
    await page.getByRole('button',{name:'관심 있어요',exact:true}).click();
    await expect(page.getByRole('button',{name:'관심 있어요',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'덜 보고 싶어요'}).click();
    await expect(page.getByText('덜 보고 싶은 기사로 접었어요.')).toBeVisible();
    await page.getByRole('button',{name:'덜 보고 싶어요'}).click();
    await page.getByText('내 관심 분야와 통계 참여 설정').click();
    await expect(page.getByLabel('지역별 관심 통계에 참여할게요 (선택)')).not.toBeChecked();
    await page.getByLabel('취미·체험',{exact:true}).check();
    const checkbox = await page.getByLabel('취미·체험',{exact:true}).boundingBox();
    expect(checkbox?.width).toBe(18);
    await page.getByRole('button',{name:'관심 설정 저장'}).click();
    await expect(page.getByText('관심 설정을 저장했어요.')).toBeVisible();
    expect(preferences.interests).toEqual(['HOBBY']); expect(preferences.analytics_opt_in).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath(`home-${width}.png`),fullPage:true});
    await page.getByRole('heading',{name:'오늘의 지역 뉴스'}).scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath(`news-${width}.png`)});
    await page.goto('/admin/missions');
    await expect(page.getByText('이 관리 화면에 접근할 권한이 없습니다.', {exact:true})).toBeVisible();
    isAdmin = true;
    await page.goto('/admin/tools');
    await expect(page.getByRole('heading',{name:'수집 작업과 API 상태'})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath(`operations-${width}.png`),fullPage:true});
    expect(errors).toEqual([]);
  });
}
