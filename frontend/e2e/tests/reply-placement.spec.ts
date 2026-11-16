import { test, expect } from '@playwright/test';

for(const width of [320,390,1366]) test(`reply parent and anonymous alignment ${width}px (synthetic API)`,async({page,baseURL},info)=>{
  if(!baseURL||!['localhost','127.0.0.1'].includes(new URL(baseURL).hostname))throw Error('Local preview only');
  await page.setViewportSize({width,height:900});
  await page.addInitScript(()=>localStorage.setItem('token','synthetic-reply'));
  const first={id:11,content:'첫 번째 댓글',author_nickname:'첫 이웃',created_at:'2026-11-16T00:00:00Z',parent_id:null,reply_to:null,deleted:false,is_owner:true,can_delete:true};
  const second={...first,id:22,content:'두 번째 댓글',author_nickname:'둘째 이웃'};
  const child={...first,id:33,content:'첫 댓글에 남기는 답글',parent_id:11,reply_to:'첫 이웃'};
  let sent=false;
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());if(url.origin===new URL(baseURL).origin)return route.continue();
    const headers={'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type,x-browser-session,authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
    let json:unknown=[];
    if(url.pathname==='/users/me')json={id:1,nickname:'테스트 주민',is_admin:false};
    if(url.pathname==='/community/dragon-status')json={current_dragon_point:0};
    if(url.pathname==='/posts/9')json={id:9,title:'답글 연결 확인',content:'본문',author_nickname:'작성자',user_id:1,is_owner:true,region_id:1,post_type:'GENERAL',created_at:first.created_at};
    if(url.pathname.endsWith('/like/status'))json={liked:false,like_count:0};
    if(url.pathname.endsWith('/follow/status'))json={following:false,scrap_count:0};
    if(url.pathname==='/posts/9/comment-page')json={items:sent?[first,child,second]:[first,second],total:sent?3:2,total_pages:1,current_page:1,page_size:6};
    if(url.pathname==='/posts/9/comments'&&request.method()==='POST'){
      expect(request.postDataJSON()).toEqual({content:child.content,parent_id:11,is_anonymous:true});sent=true;json=child;
    }
    return route.fulfill({headers,json});
  });
  await page.goto('/posts/9');await page.getByRole('button',{name:'첫 이웃 댓글에 답글 달기'}).click();
  const reply=page.getByRole('textbox',{name:'답글 내용'});await reply.fill(child.content);
  const form=page.locator('form').filter({has:reply});await form.getByRole('checkbox',{name:'익명',exact:true}).check();
  const alignment=await form.locator('.account-checkbox').evaluate(label=>{
    const input=label.querySelector('input')!.getBoundingClientRect(),box=label.getBoundingClientRect();
    return {offset:Math.abs(input.y+input.height/2-box.y-box.height/2),width:input.width};
  });expect(alignment.offset).toBeLessThan(2);expect(alignment.width).toBe(18);
  await page.screenshot({path:info.outputPath(`reply-compose-${width}.png`),fullPage:true});
  await form.getByRole('button',{name:'답글 등록'}).click();
  await expect(page.getByText(child.content,{exact:true})).toBeVisible();
  const rows=page.locator('.comment-item');await expect(rows.nth(1)).toContainText(child.content);await expect(rows.nth(2)).toContainText(second.content);
  await page.reload();await expect(rows.nth(1)).toContainText(child.content);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath(`reply-correct-${width}.png`),fullPage:true});
});
