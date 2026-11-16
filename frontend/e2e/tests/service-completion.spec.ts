import { test, expect } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`daily news board and one-level replies ${width}px (synthetic API)`, async ({page, baseURL}, info) => {
    if (!baseURL || !["localhost","127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({width,height:900});
    await page.addInitScript(() => localStorage.setItem("token","synthetic-session-marker"));
    let reaction: string | null = null, isAdmin = false, postReads = 0, newsReads = 0, commentReads = 0;
    const comments = Array.from({length:7},(_,i) => ({id:i+1,content:`이웃의 의견 ${i+1}`,author_nickname:`이웃${i+1}`,created_at:'2026-11-03T00:00:00',parent_id:null as number|null,reply_to:null as string|null,deleted:false,is_owner:false,can_delete:false}));
    const articles = ['용인시','기흥구','수지구','처인구'].flatMap((region,i) => Array.from({length:3},(_,j) => ({id:i*3+j+1,title:`${region} 문화 소식 ${j+1}`,description:'주민을 위한 문화 프로그램이 열립니다. 자세한 안내는 기사 원문에서 확인하세요.',link:`https://example.test/${i}/${j}`,source:'example.test',published_at:'2026-11-03T00:00:00Z',region,like_count:0,comment_count:0,reaction:null})));
    await page.route("**/*", async route => {
      const request=route.request(), url=new URL(request.url()), path=url.pathname.replace('/api-fixture','');
      if (url.origin === new URL(baseURL).origin && !url.pathname.startsWith('/api-fixture')) return route.continue();
      const headers = { 'Access-Control-Allow-Origin': baseURL, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,x-browser-session,authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS' };
      if (request.method() === 'OPTIONS') return route.fulfill({status:204,headers});
      let json: unknown = [];
      if (path.startsWith('/uploads/profile_')) return route.fulfill({path:'public/icons/seed/profile.svg',contentType:'image/svg+xml'});
      if (path === '/users/me') json={id:7,is_admin:isAdmin,role:isAdmin ? 'ADMIN' : 'RESIDENT',permissions:[],region_id:2,is_phone_verified:true,is_residence_verified:true};
      else if (path === '/admin/roles') json={items:[{id:7,nickname:'시연 운영자',role:'ADMIN'}],total:1,roles:{RESIDENT:[]}};
      else if (path === '/admin/operations') json={jobs:[{id:1,kind:'NEWS',status:'SUCCEEDED',attempts:1,result_count:12,error_code:null}],metrics:[]};
      else if (path === '/admin/news/analytics') json={notice:'갱신이 끝난 뉴스의 집계입니다.',total:0,items:[]};
      else if (path === '/posts/admin/reports') json=[];
      else if (path === '/posts/admin/stats') json={stats:{total_posts:0,total_issues:0,review:0,participating:0,resolved:0},recent_issues:[]};
      else if (path === '/regions') json=[{id:1,name:'경기도 용인시 기흥구'},{id:2,name:'경기도 용인시 수지구'},{id:3,name:'경기도 용인시 처인구'}];
      else if (path === '/news') json=articles.slice(0,3);
      else if (path === '/news/board') {newsReads++;json={items:articles.filter(a => !url.searchParams.get('district') || a.region === '용인시' || a.region === url.searchParams.get('district')).map(a=>({...a,reaction,like_count:reaction==='LIKE'?1:0,comment_count:comments.length})),edition_date:'2026-11-03',delayed:false};}
      else if (path.endsWith('/reaction')) {reaction=request.method()==='DELETE'?null:request.postDataJSON().reaction;json={reaction,like_count:reaction?1:0};}
      else if (path.endsWith('/comment-page')) {commentReads++;const n=Number(url.searchParams.get('page')||1);json={items:comments.slice((n-1)*6,n*6).map(c=>({...c,author_profile_image_url:c.id===1?'/uploads/profile_'+'a'.repeat(32)+'.jpg':null})),total:comments.length,total_pages:Math.ceil(comments.length/6),current_page:n,page_size:6};}
      else if (path.endsWith('/comments') && request.method()==='POST') {const body=request.postDataJSON();comments.push({...comments[0],id:comments.length+1,content:body.content,parent_id:body.parent_id,reply_to:'이웃7'});json=comments.at(-1);}
      else if (path === '/community/dragon-status') json={current_dragon_point:150};
      else if (path === '/missions/daily') json={mission:null,verification:null};
      else if (path === '/posts' || path === '/volunteers') {postReads++;json={items:[],total_pages:1,current_page:1};}
      return route.fulfill({json,headers});
    });
    const errors: string[]=[]; page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    const home = page.getByRole('region',{name:'지역 뉴스'});
    await expect(home.getByRole('heading',{level:3})).toHaveCount(3);
    await expect(home.getByText('수지구',{exact:true})).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'오늘 동네 한 바퀴'})).toHaveCount(0);
    await expect(page.getByText('내 관심 분야와 통계 참여 설정')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'관심 있어요'})).toHaveCount(0);
    await expect(home.getByText(/오전 8시/)).toHaveCount(0);
    await page.screenshot({path:info.outputPath(`home-${width}.png`),fullPage:true});
    await home.getByRole('link',{name:'더 보기 →',exact:true}).click();
    const board = page.getByRole('region',{name:'오늘의 뉴스',exact:true});
    await expect(board.locator('.news-card')).toHaveCount(6);
    await expect(board.getByText('매일 오전 8시(한국 시간)에 뉴스가 새로고침됩니다.',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'글쓰기',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'검색',exact:true})).toBeVisible();
    await expect(page.getByRole('textbox',{name:'뉴스 검색',exact:true})).toBeVisible();
    await expect(board.getByText('기흥구',{exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'용인시 전체 보기',exact:true}).click();
    await expect(board.locator('.news-card')).toHaveCount(12);
    await page.getByRole('button',{name:'수지구만 보기',exact:true}).click();
    await expect(board.locator('.news-card')).toHaveCount(6);
    await board.locator('.news-open').first().click();
    await expect(board.locator('.news-card').first().getByText(articles[0].description,{exact:true})).toHaveCount(1);
    const photo=page.getByRole('region',{name:'댓글',exact:true}).getByRole('img',{name:'프로필 사진'});
    await expect(photo).toBeVisible();
    await expect.poll(()=>photo.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
    const initialNewsReads=newsReads;
    await page.getByRole('button',{name:'좋아요 0',exact:true}).click();
    await expect(page.getByRole('button',{name:'좋아요 1',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(page.getByRole('button',{name:'좋아요 1',exact:true})).toBeEnabled();
    await expect(page.getByRole('button',{name:/싫어요/})).toHaveCount(0);
    expect(newsReads).toBe(initialNewsReads);
    const before = postReads;
    await page.getByRole('button',{name:'댓글 2페이지',exact:true}).click();
    await page.getByLabel('댓글 내용',{exact:true}).fill('작성 중인 기본 댓글');
    await page.getByRole('button',{name:'이웃7 댓글에 답글 달기'}).click();
    await expect(page.getByLabel('댓글 내용',{exact:true})).toHaveValue('작성 중인 기본 댓글');
    await expect(page.getByRole('group',{name:'댓글 작성자'}).first().locator('.ui-icon')).toBeVisible();
    const beforeReplyReads=commentReads;
    await expect(page.getByLabel('답글 내용')).toBeFocused();
    await expect(page.getByText('@이웃7',{exact:true})).toBeVisible();
    await page.getByLabel('답글 내용').fill('다른 지역에서도 함께 응원해요.');
    await page.getByRole('button',{name:'답글 등록',exact:true}).click();
    await expect(page.getByText('다른 지역에서도 함께 응원해요.')).toBeVisible();
    await expect(page.getByLabel('댓글 내용',{exact:true})).toHaveValue('작성 중인 기본 댓글');
    expect(postReads).toBe(before);
    expect(newsReads).toBe(initialNewsReads);
    // The server resolves the reply's parent/page; refresh only that comment page once.
    expect(commentReads).toBe(beforeReplyReads + 1);
    await expect(page.getByRole('button',{name:/스크랩/})).toHaveCount(0);
    await board.locator('.news-detail').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath(`news-${width}.png`),fullPage:true});
    await page.getByRole('region',{name:'댓글',exact:true}).screenshot({path:info.outputPath(`replies-${width}.png`)});
    isAdmin=true; await page.goto('/posts');
    const adminLink=page.getByRole('link',{name:'관리자',exact:true});
    await expect(adminLink).toHaveAttribute('href','/admin');
    await adminLink.click();
    await expect(page.getByRole('heading',{name:'관리자 통합 대시보드'})).toBeVisible();
    await expect(page.getByRole('link',{name:'내 운영 도구'})).toHaveCount(0);
    await page.screenshot({path:info.outputPath(`operations-${width}.png`),fullPage:true});
    expect(errors).toEqual([]);
  });
}
