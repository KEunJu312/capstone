import { test, expect } from "@playwright/test";
for (const width of [320,390,1366]) {
 test(`report review editing and member lookup ${width}px (synthetic API)`,async({page,baseURL},info)=>{
  if(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname))throw Error('Local preview only');
  await page.setViewportSize({width,height:900});
  const cert={cert_id:31,volunteer_id:12,volunteer_title:'동네 공원 정리 활동',user_id:8,user_nickname:'테스트 참여자',user_email:'participant@example.test',can_view_member:true,is_report:true,content:'활동 구역을 정리하고 사진과 함께 보고서를 작성했습니다.',image_url:'/uploads/reports/00000000000000000000000000000001.pdf',revision:2,created_at:'2026-11-16T00:00:00Z',updated_at:'2026-11-16T01:00:00Z'};
  const member={id:8,nickname:'테스트 참여자',email:'participant@example.test',country:'KR',login_provider:'NAVER',email_from_social:true,role:'RESIDENT',region_name:'경기도 용인시 수지구',total_point:0};
  let edited=false;
  await page.route('**/*',async route=>{
   const request=route.request();const url=new URL(request.url());
   if(url.origin===new URL(baseURL).origin)return route.continue();
   const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type,x-browser-session,authorization','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS'};
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   let json:unknown=[];
   if(url.pathname==='/users/me')json={id:1,nickname:'테스트 관리자',is_admin:true,role:'ADMIN',total_point:0};
   if(url.pathname==='/community/dragon-status')json={current_dragon_point:100};
   if(url.pathname==='/users/admin/certifications')json=[cert,{...cert,cert_id:32,is_report:false}];
   if(url.pathname.startsWith('/users/admin/members/'))json=member;
   if(url.pathname==='/users/admin/members')json={items:[member],total:1,page:1};
   if(url.pathname==='/users/me/applications')json=[{application_id:1,volunteer_id:12,title:'동네 공원 정리 활동',status:'APPROVED',cert_status:'PENDING',cert_content:edited?'최종 수정한 보고서':'기존 보고서',cert_revision:edited?3:2,cert_can_submit:true,cert_deadline:new Date(Date.now()+86400000).toISOString(),start_date:'2026-11-15T00:00:00Z',end_date:'2026-11-16T00:00:00Z',activity_type:'OFFICIAL'}];
   if(url.pathname==='/volunteers/12/certifications'&&request.method()==='PUT'){expect(request.postData()).toContain('최종 수정한 보고서');edited=true;json={revision:3};}
   if(url.pathname.startsWith('/uploads/reports/'))return route.fulfill({headers,contentType:'application/pdf',body:'%PDF-1.7\nreport\n%%EOF'});
   return route.fulfill({headers,json});
  });
  await page.goto('/login');await page.evaluate(()=>localStorage.setItem('token','synthetic-admin'));
  await page.goto('/admin/certifications');await expect(page.getByText(cert.content)).toBeVisible();
  await page.getByRole('button',{name:'회원 정보'}).click();await expect(page.getByRole('dialog')).toContainText('participant@example.test');await page.keyboard.press('Escape');
  await page.getByRole('button',{name:/참여자 개별 인증/}).click();await expect(page.getByText('참여자 · 테스트 참여자')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath(`review-${width}.png`),fullPage:true});
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'보고서 다운로드 (PDF)'}).click();expect((await download).suggestedFilename()).toBe('활동보고서.pdf');
  await page.goto('/mypage?tab=MY_VOLUNTEERS');await page.getByRole('button',{name:'보고서 수정'}).click();
  const input=page.getByRole('textbox',{name:'보고 내용'});await expect(input).toHaveValue('기존 보고서');await input.fill('최종 수정한 보고서');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath(`report-edit-${width}.png`),fullPage:true});
  const template=page.waitForEvent('download');await page.getByRole('link',{name:'참여자 활동 보고서 (Word)'}).click();expect((await template).suggestedFilename()).toBe('participant-report.docx');
  await page.getByRole('button',{name:'수정본 제출'}).click();await expect(page.getByText('"최종 수정한 보고서"')).toBeVisible();expect(edited).toBe(true);
  await page.goto('/admin/users');const search=page.getByRole('textbox',{name:'닉네임 또는 이메일'});
  await expect(search).toHaveCSS('background-color','rgb(255, 255, 255)');await expect(search).toHaveCSS('color','rgb(23, 43, 77)');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}
