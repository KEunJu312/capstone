import { test, expect } from "@playwright/test";
import path from "node:path";
import sharp from "sharp";

test("all active mascot frames keep transparent margins (local assets)", async () => {
  const visibleSizes: number[] = [];
  for (const stage of ["hatch", "young", "adult"]) for (const pose of ["walk-a", "walk-b", "look", "wave", "sleep", "joy"]) {
    const walking = stage === "young" ? "stride-" : stage === "adult" ? "tail-" : "";
    const {data, info} = await sharp(path.resolve("public/mascot/motions", `${stage}-${pose}-${pose.startsWith("walk") ? walking : ""}framed.webp`)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    let edgeAlpha = 0, minX=info.width, minY=info.height, maxX=-1, maxY=-1;
    for (let y=0; y<info.height; y++) for (let x=0; x<info.width; x++) {
      if (data[(y*info.width+x)*info.channels+3]>=128) { minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y); }
      if (x<8 || y<8 || x>=info.width-8 || y>=info.height-8) edgeAlpha = Math.max(edgeAlpha, data[(y*info.width+x)*info.channels+3]);
    }
    expect(edgeAlpha, `${stage}-${pose} must not touch the frame edge`).toBe(0);
    expect(info.width).toBe(240); expect(info.height).toBe(240);
    visibleSizes.push(Math.max(maxX-minX+1,maxY-minY+1));
  }
  expect(Math.min(...visibleSizes)).toBeGreaterThanOrEqual(186);
  expect(Math.max(...visibleSizes)-Math.min(...visibleSizes)).toBeLessThanOrEqual(4);
});

for (const sample of [100,500,2000].flatMap(points => [390,1366].map(width => ({points,width})))) {
  test(`grown pet ${sample.points}P varied poses and bounded walking ${sample.width}px (synthetic API)`, async ({page,baseURL}, info)=>{
    if (!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Local only');
    await page.setViewportSize({width:sample.width,height:850});
    await page.clock.install();
    let appearance:number|null=null;
    await page.addInitScript(()=>localStorage.setItem('token','synthetic-pet'));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL!).origin && !url.pathname.startsWith("/api-fixture")) return route.continue();
      if (route.request().method() === "OPTIONS") return route.fulfill({status:204,headers:{"Access-Control-Allow-Origin":baseURL!,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"content-type,x-browser-session,authorization","Access-Control-Allow-Methods":"GET,POST,PUT,OPTIONS"}});
      const path=new URL(route.request().url()).pathname.replace('/api-fixture','');
      if(path==='/account/pet' && route.request().method()==='PUT')appearance=route.request().postDataJSON().appearance;
      return route.fulfill({headers:{"Access-Control-Allow-Origin":baseURL!,"Access-Control-Allow-Credentials":"true"},json: path==='/account/pet' ? {appearance} : path==='/users/me' ? {id:42,nickname:'테스트',is_admin:false,region_id:1} : path==='/community/dragon-status' ? {current_dragon_point:sample.points} : path.startsWith('/posts') || path.startsWith('/volunteers') ? {items:[],total_pages:1,current_page:1} : path==='/missions/daily' ? {mission:null,verification:null} : []});
    });
    await page.goto('/');
    const pet=page.getByRole('region',{name:'화면 마스코트',exact:true});
    const loaded = () => expect.poll(() => pet.locator('img').evaluateAll(imgs => imgs.length > 0 && imgs.every(img => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0))).toBe(true);
    await expect(pet).toHaveAttribute('data-activity','look');
    await loaded();
    const start=(await pet.boundingBox())!;
    expect((await pet.locator('.dragon-avatar').boundingBox())!.width).toBeCloseTo(120*(sample.points===100?.82:sample.points===500?.9:1),1);
    await page.clock.runFor(3300);
    await expect(pet).toHaveAttribute('data-activity','walk');
    await expect(pet.locator('img')).toHaveCount(2);
    await loaded();
    await page.clock.runFor(1400);
    expect((await pet.boundingBox())!.x).toBeLessThan(start.x);
    await expect(pet).toHaveAttribute('data-facing','left');
    expect(await pet.locator('.dragon-avatar').evaluate(el=>getComputedStyle(el).transform)).toBe('matrix(-1, 0, 0, 1, 0, 0)');
    const opacity=await pet.locator('img').evaluateAll(imgs=>imgs.map(img=>getComputedStyle(img).opacity));
    expect(opacity.sort()).toEqual(['0','1']);
    await page.screenshot({path:info.outputPath('walking.png')});
    await page.clock.runFor(2800);await expect(pet).toHaveAttribute('data-activity','wave');
    await loaded();
    await page.clock.runFor(2600);await expect(pet).toHaveAttribute('data-activity','rest');
    await loaded();
    await expect(pet.locator('img')).toHaveAttribute('src',/motions.*framed/);
    await page.clock.runFor(2400);await expect(pet).toHaveAttribute('data-activity','sleep');
    await expect(pet.locator('img')).toHaveAttribute('src',/sleep/);
    await loaded();
    await page.screenshot({path:info.outputPath('sleeping.png')});
    await page.clock.runFor(5200);await expect(pet).toHaveAttribute('data-activity','walk');
    await page.clock.runFor(4200);await expect(pet).toHaveAttribute('data-activity','joy');
    await loaded();
    const bounds=(await pet.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(8);expect(bounds.x+bounds.width).toBeLessThanOrEqual(sample.width);
    await page.clock.runFor(2400);await expect(pet).toHaveAttribute('data-activity','look');
    await page.clock.runFor(3200);await expect(pet).toHaveAttribute('data-activity','walk');
    await expect(pet).toHaveAttribute('data-facing','right');
    const rightStart=(await pet.boundingBox())!.x;
    await page.clock.runFor(800);
    expect((await pet.boundingBox())!.x).toBeGreaterThan(rightStart);
    expect(await pet.locator('.dragon-avatar').evaluate(el=>getComputedStyle(el).transform)).toBe('none');
    await page.screenshot({path:info.outputPath('walking-right.png')});
    await page.getByRole('button',{name:'마스코트 움직임 멈춤'}).click();
    await page.clock.runFor(20000);await expect(pet).toHaveAttribute('data-activity','walk');
    await page.getByRole('button',{name:/ 이동$/}).press('Enter');
    await expect(pet).toHaveAttribute('data-activity','wave');
    await loaded();
    await page.screenshot({path:info.outputPath('greeting.png')});
    const select=page.getByRole('combobox',{name:'펫 모습'});
    await expect(select.locator('option')).toHaveCount(sample.points===100?2:sample.points===500?3:4);
    await select.selectOption('0');await expect(pet).toHaveAttribute('data-activity','egg');
    await page.reload();await expect(pet).toHaveAttribute('data-activity','egg');
    await expect(page.getByText(`현재 에너지 ${sample.points.toLocaleString()} P`)).toBeVisible();
    await select.selectOption(String(sample.points===100?1:sample.points===500?2:3));
    await expect(pet).not.toHaveAttribute('data-activity','egg');
  });
}
