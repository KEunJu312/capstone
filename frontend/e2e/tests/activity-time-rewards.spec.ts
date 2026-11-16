import { test, expect } from '@playwright/test';

for (const width of [320,390,1366]) test(`time rewards and compact activity layout ${width}px (synthetic API)`,async({page,baseURL},info)=>{
  if(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname))throw Error('Local preview only');
  await page.setViewportSize({width,height:900});await page.addInitScript(()=>localStorage.setItem('token','synthetic-time-reward'));
  let approved=false,submitted=false;
  const activity={id:9,title:'두 사람이 함께하는 공원 정리',content:'공동 공간을 정리합니다.',location:'용인시 공원',capacity:1,expected_minutes:120,reward_point:0,reward_policy:'TIME_V1',activity_type:'COMMUNITY',service_category:'ENVIRONMENT',user_id:7,author_nickname:'테스트 주최자',region_id:1,start_date:'2030-11-17T00:00:00Z',end_date:'2030-11-17T08:00:00Z',status:'RECRUITING',created_at:'2026-11-16T00:00:00Z'};
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin===new URL(baseURL).origin)return route.continue();
    const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type,x-browser-session,authorization','Access-Control-Allow-Methods':'GET,POST,PATCH,PUT,OPTIONS'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    let json:unknown=[];
    if(url.pathname==='/users/me')json={id:1,nickname:'테스트 운영자',is_admin:true,total_point:0,phone_verified_at:'2026-01-01',residence_valid:true};
    if(url.pathname==='/community/dragon-status')json={current_dragon_point:0};
    if(url.pathname==='/volunteers/9')json=approved?{...activity,activity_type:'OFFICIAL',reward_point:100,reward_budget:200,reward_spent:0,reward_review_note:'공동 공간 정리',reward_budget_summary:{reserved:200,released:0,settled:false}}:activity;
    if(url.pathname==='/volunteers/9/status')json={app_count:0,is_applied:false};
    if(url.pathname==='/volunteers/9/comment-page')json={items:[],total:0,total_pages:1,current_page:1,page_size:6};
    if(url.pathname==='/volunteers/9/promote'){
      expect(req.postDataJSON()).toEqual({expected_minutes:120,review_note:'공동 공간 정리',public_benefit_confirmed:true,safety_confirmed:true,budget_confirmed:true});approved=true;json={...activity,activity_type:'OFFICIAL',reward_point:100};
    }
    if(url.pathname==='/users/me/applications')json=[{application_id:1,volunteer_id:9,title:activity.title,status:'APPLIED',cert_status:submitted?'PENDING':null,cert_can_submit:true,cert_deadline:'2030-11-24T08:00:00Z',start_date:'2026-11-15T00:00:00Z',end_date:'2026-11-15T08:00:00Z',activity_type:'OFFICIAL',reward_policy:'TIME_V1',reward_point:100}];
    if(url.pathname==='/volunteers/9/certifications' && req.method()==='POST'){
      expect(req.postData()).toContain('2026-11-15T00:00:00.000Z');expect(req.postData()).toContain('2026-11-15T02:30:00.000Z');submitted=true;json={message:'보고서를 제출했습니다.',revision:1};
    }
    return route.fulfill({headers,json});
  });
  await page.goto('/volunteers/9');await expect(page.getByRole('heading',{name:activity.title})).toBeVisible();
  expect((await page.locator('.site-header').boundingBox())!.height).toBeLessThanOrEqual(width>600?60:112);
  const row=await page.locator('.activity-detail-author').boundingBox(),button=await page.locator('.activity-detail-author .message-trigger').boundingBox();
  expect(Math.abs(row!.x+row!.width-button!.x-button!.width)).toBeLessThan(2);
  expect((await page.locator('.activity-type-heading .activity-type-icon').boundingBox())!.width).toBe(32);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath(`activity-detail-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'지급 승인',exact:true}).click();
  const dialog=page.getByRole('dialog');await expect(dialog.getByText(/승인 예산 200P/)).toBeVisible();
  await dialog.getByRole('textbox').fill('공동 공간 정리');for(const box of await dialog.getByRole('checkbox').all())await box.check();
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.screenshot({path:info.outputPath(`reward-approval-${width}.png`)});
  await dialog.getByRole('button',{name:'지급 대상으로 승인'}).click();await expect(dialog).not.toBeVisible();
  await expect(page.getByText('참여 시간에 따라 최대 100P')).toBeVisible();
  await page.goto('/mypage?tab=MY_VOLUNTEERS');await page.getByRole('button',{name:'활동 인증하기',exact:true}).click();
  await page.getByLabel('시작',{exact:true}).fill('2026-11-15T09:00');await page.getByLabel('종료',{exact:true}).fill('2026-11-15T11:30');
  await page.getByLabel('휴게시간 (분)').fill('30');await page.getByLabel('보고 내용',{exact:true}).fill('실제 공원을 정리했습니다.');
  await expect(page.getByText('실제 활동 120분 · 심사 후 최대 100P')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath(`time-report-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'보고서 제출',exact:true}).click();await expect(page.locator('.report-form')).toHaveCount(0);
  await page.goto('/support/notices');await page.getByRole('link',{name:'[필독] 지역 참여·포인트·활동 인증 안내'}).click();
  await expect(page.getByRole('heading',{name:'한 명이 참여해도 받을 수 있습니다'})).toBeVisible();
});
