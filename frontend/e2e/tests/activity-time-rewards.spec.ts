import { test, expect } from '@playwright/test';

for (const width of [320,390,1366]) test(`activity time policy inputs report feedback and layout ${width}px (synthetic API)`,async({page,baseURL},info)=>{
 if(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname))throw Error('Local preview only');
 await page.setViewportSize({width,height:900});await page.addInitScript(()=>localStorage.setItem('token','synthetic-time-reward'));
 let submitted=false,failCreate=true;
 const activity={id:9,title:'혼자 진행하는 공원 정리',content:'공동 공간을 정리합니다.',location:'용인시 공원',capacity:0,expected_minutes:30,reward_point:150,reward_policy:'TIME_V2',activity_type:'COMMUNITY',service_category:'ENVIRONMENT',user_id:7,author_nickname:'테스트 주최자',region_id:1,start_date:'2026-11-15T00:00:00Z',end_date:'2030-11-17T08:00:00Z',status:'RECRUITING',created_at:'2026-11-16T00:00:00Z'};
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin===new URL(baseURL).origin)return route.continue();
  const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type,x-browser-session,authorization','Access-Control-Allow-Methods':'GET,POST,PATCH,PUT,OPTIONS'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  let json:unknown=[];
  if(url.pathname==='/users/me')json={id:1,nickname:'테스트 주민',is_admin:false,total_point:0,phone_verified_at:'2026-01-01',residence_valid:true};
  if(url.pathname==='/community/dragon-status')json={current_dragon_point:0};
  if(url.pathname==='/volunteers/9')json=activity;
  if(url.pathname==='/volunteers/9/status')json={app_count:0,is_applied:false};
  if(url.pathname==='/volunteers/9/comment-page')json={items:[],total:0,total_pages:1,current_page:1,page_size:6};
  if(url.pathname==='/volunteers' && req.method()==='GET')json={items:[activity,{...activity,id:10,title:'종료된 주민 활동',end_date:'2026-11-15T08:00:00Z',paid_points:100}],total_pages:1,current_page:1};
  if(url.pathname==='/volunteers' && req.method()==='POST'){
   expect(req.postDataJSON()).toMatchObject({capacity:0,expected_minutes:30,activity_type:'COMMUNITY'});
   if(failCreate){failCreate=false;return route.fulfill({status:422,headers,json:{message:'활동을 등록하지 못했습니다. 입력 내용을 확인한 뒤 다시 시도해 주세요.'}});}
   json={id:11};
  }
  if(url.pathname==='/users/me/applications')json=[{application_id:1,volunteer_id:9,title:activity.title,status:'APPLIED',cert_status:submitted?'PENDING':'REJECTED',cert_id:1,cert_revision:2,cert_image_url:'/uploads/test.png',cert_reject_reason:submitted?null:'사진 날짜를 보완해 주세요.',cert_can_submit:true,cert_deadline:'2030-11-24T08:00:00Z',start_date:'2026-11-15T00:00:00Z',end_date:'2026-11-15T08:00:00Z',activity_type:'COMMUNITY',reward_policy:'TIME_V2',reward_point:150}];
  if(url.pathname==='/uploads/test.png')return route.fulfill({headers,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="#d9e9ef"/></svg>'});
  if(url.pathname==='/volunteers/9/certifications' && req.method()==='PUT'){
   expect(req.postData()).toContain('2026-11-15T00:00:00.000Z');expect(req.postData()).toContain('2026-11-15T02:30:00.000Z');submitted=true;json={message:'보고서를 제출했습니다.',revision:3};
  }
  return route.fulfill({headers,json});
 });
 await page.goto('/volunteers');await expect(page.getByRole('button',{name:'공식 활동',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'지급 승인',exact:true})).toHaveCount(0);
 await expect(page.getByText('총 100P 지급 완료')).toBeVisible();
 const badges=page.locator('.activity-card .activity-reward');expect(await badges.nth(0).evaluate(e=>getComputedStyle(e).fontSize)).toBe(await badges.nth(1).evaluate(e=>getComputedStyle(e).fontSize));
 await page.screenshot({path:info.outputPath(`activities-${width}.png`)});
 await page.getByRole('button',{name:'활동 등록',exact:true}).click();
 await page.getByPlaceholder('같이 할 활동의 제목을 적어주세요.').fill('혼자 하는 활동');await page.getByPlaceholder('예: 기흥 호수공원').fill('공원');
 await page.getByLabel('참여자 모집 정원 (주최자 제외)').fill('0');
 await page.locator('input[type=date]').nth(0).fill('2030-11-17');await page.locator('input[type=date]').nth(1).fill('2030-11-17');
 await page.getByPlaceholder('활동 일시, 준비물 등 상세 내용을 적어주세요.').fill('혼자 공원을 정리합니다.');
 const minutes=page.getByLabel('1인 예상 활동 시간 (분)');await minutes.fill('');await expect(minutes).toHaveValue('');
 await page.getByRole('button',{name:'주민 활동 등록',exact:true}).click();expect(await minutes.evaluate((e:HTMLInputElement)=>e.validationMessage)).toBe('1인 예상 활동 시간을 입력해 주세요.');
 await minutes.fill('30');await page.getByRole('button',{name:'주민 활동 등록',exact:true}).click();
 const notice=page.locator('.ui-snackbar p');await expect(notice).toContainText('못했습니다.');
 expect(await notice.evaluate(e=>{const node=e.firstChild!,text=node.textContent!,start=text.indexOf('못했습니다.');const range=document.createRange();range.setStart(node,start);range.setEnd(node,start+6);return range.getClientRects().length;})).toBe(1);
 await page.getByRole('button',{name:'주민 활동 등록',exact:true}).click();await expect(notice).toHaveText('활동이 등록되었습니다.');
 expect((await notice.boundingBox())!.height).toBeLessThan(25);await page.screenshot({path:info.outputPath(`toast-${width}.png`)});
 await page.goto('/volunteers/9');await expect(page.getByRole('heading',{name:activity.title})).toBeVisible();
 await expect(page.getByText('포인트 없음',{exact:false})).toHaveCount(0);await expect(page.getByText('자율 참여',{exact:true})).toBeVisible();
 const row=await page.locator('.activity-detail-author').boundingBox(),button=await page.locator('.activity-detail-author .message-trigger').boundingBox();expect(Math.abs(row!.x+row!.width-button!.x-button!.width)).toBeLessThan(2);
 await page.goto('/mypage?tab=MY_VOLUNTEERS');await page.getByRole('button',{name:'보고서 보완',exact:true}).click();
 await expect(page.getByText('반려 사유: 사진 날짜를 보완해 주세요.',{exact:true})).toHaveCount(1);await expect(page.getByRole('img',{name:'인증 사진',exact:true})).toHaveCount(1);
 expect(await page.locator('.ui-icon-profile').first().evaluate(e=>getComputedStyle(e).borderWidth)).toBe('0px');
 await page.getByLabel('시작',{exact:true}).fill('2026-11-15T09:00');await page.getByLabel('종료',{exact:true}).fill('2026-11-15T11:30');await page.getByLabel('휴게시간 (분)').fill('30');
 await expect(page.getByText('실제 활동 120분 · 심사 후 최대 100P')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath(`report-${width}.png`),fullPage:true});
 await page.getByRole('button',{name:'수정본 제출',exact:true}).click();await expect(page.locator('.report-form')).toHaveCount(0);
 await page.goto('/support/notices/activity-certification');await expect(page.getByRole('heading',{name:'주민 활동과 공식 활동은 무엇이 다른가요?'})).toBeVisible();
});
