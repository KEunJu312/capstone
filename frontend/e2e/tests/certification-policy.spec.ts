import { test, expect } from '@playwright/test';

for (const width of [320, 390, 1366]) {
  test(`certification deadline rejection and approval conflict ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname)) throw Error('Local preview only');
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('token','synthetic-report-test'));
    let state = 'PENDING';
    await page.route('**/*', async route => {
      const request=route.request(), url=new URL(request.url());
      if(url.origin===new URL(baseURL).origin) return route.continue();
      const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type,x-browser-session,authorization','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS'};
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
      let json:unknown=[];
      if(url.pathname==='/users/me')json={id:1,nickname:'테스트 운영자',is_admin:true,total_point:0};
      if(url.pathname==='/community/dragon-status')json={current_dragon_point:0};
      if(url.pathname==='/users/me/applications')json=[{application_id:1,volunteer_id:12,title:'인증 절차 테스트',status:'APPLIED',cert_status:state==='EXPIRED'?'REJECTED':state,cert_revision:2,cert_content:'기존 보고서',cert_can_submit:['PENDING','REJECTED'].includes(state),cert_deadline:new Date(Date.now()+(state==='EXPIRED'?-1:1)*86400000).toISOString(),cert_reject_reason:state==='REJECTED'||state==='EXPIRED'?'날짜가 보이는 사진을 첨부해 주세요.':null,cert_block_reason:state==='APPROVED'?'승인된 보고서는 수정하거나 다시 제출할 수 없습니다.':state==='EXPIRED'?'인증 기한이 지났습니다.':null,start_date:'2026-11-14T00:00:00Z',end_date:'2026-11-15T00:00:00Z',activity_type:'OFFICIAL'}];
      if(url.pathname==='/volunteers/12/certifications'&&request.method()==='PUT')return route.fulfill({status:409,headers,json:{message:'승인된 보고서는 수정하거나 다시 제출할 수 없습니다.'}});
      if(url.pathname==='/users/admin/certifications')json=[{cert_id:1,volunteer_id:12,volunteer_title:'심사 테스트',user_id:8,user_nickname:'테스트 참여자',can_view_member:false,is_report:true,content:'보고 내용',revision:2,created_at:'2026-11-16T00:00:00Z'}];
      if(url.pathname==='/volunteers/certifications/1/reject'){
        expect(url.searchParams.get('reason')).toBe('날짜가 보이는 사진을 첨부해 주세요.');
        expect(url.searchParams.get('revision')).toBe('2');json={message:'반려되었습니다.'};
      }
      return route.fulfill({headers,json});
    });
    await page.goto('/mypage?tab=MY_VOLUNTEERS');
    await expect(page.getByRole('link',{name:/활동 인증 심사/})).toHaveCount(0);
    await page.getByRole('button',{name:'보고서 수정'}).click();
    await expect(page.getByText('파일을 새로 선택하지 않으면 기존 첨부를 유지합니다.')).toHaveCount(0);
    state='APPROVED';
    await page.getByRole('button',{name:'수정본 제출'}).click();
    await expect(page.locator('.report-form').getByRole('alert')).toContainText('승인된 보고서');
    await page.getByRole('button',{name:'최신 상태 확인'}).click();
    await expect(page.getByRole('button',{name:'보고서 수정'})).toHaveCount(0);
    state='REJECTED';await page.reload();
    await expect(page.getByText('반려 사유: 날짜가 보이는 사진을 첨부해 주세요.')).toBeVisible();
    await expect(page.getByRole('button',{name:'보고서 보완'})).toBeVisible();
    await page.screenshot({path:info.outputPath(`resubmission-${width}.png`)});
    state='EXPIRED';await page.reload();
    await expect(page.getByText('인증 기한이 지났습니다.')).toBeVisible();
    await expect(page.getByRole('button',{name:'보고서 보완'})).toHaveCount(0);
    await page.goto('/admin/certifications');await page.getByRole('button',{name:'반려하기'}).click();
    const dialog=page.getByRole('dialog',{name:'반려 사유'});
    await dialog.getByRole('combobox').selectOption('직접 입력');
    await dialog.getByRole('textbox',{name:'보완할 내용'}).fill('날짜가 보이는 사진을 첨부해 주세요.');
    expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.screenshot({path:info.outputPath(`rejection-${width}.png`)});
    await dialog.getByRole('button',{name:'반려 확정'}).click();await expect(dialog).not.toBeVisible();
    await page.goto('/support/notices');await page.getByRole('link',{name:/\[필독\] 지역 참여/}).click();
    await expect(page).toHaveURL(/\/support\/notices\/activity-certification$/);
    await expect(page.getByRole('heading',{name:'활동 종료 후 7일 안에 제출'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}
