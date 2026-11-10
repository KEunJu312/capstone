import { test, expect } from "@playwright/test";

for (const sample of [{points:100,width:390}, {points:500,width:1280}, {points:2000,width:320}]) {
  test(`grown pet ${sample.points}P varied poses and bounded walking ${sample.width}px (synthetic API)`, async ({page,baseURL}, info)=>{
    if (!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Local only');
    await page.setViewportSize({width:sample.width,height:850});
    await page.clock.install();
    await page.route('**/api-fixture/**', route=>{
      const path=new URL(route.request().url()).pathname.replace('/api-fixture','');
      return route.fulfill({json: path==='/community/dragon-status' ? {current_dragon_point:sample.points} : path.startsWith('/posts') || path.startsWith('/volunteers') ? {items:[],total_pages:1,current_page:1} : path==='/missions/daily' ? {mission:null,verification:null} : []});
    });
    await page.goto('/');
    const pet=page.getByRole('region',{name:'화면 마스코트',exact:true});
    await expect(pet).toHaveAttribute('data-activity','look');
    const start=(await pet.boundingBox())!;
    await page.clock.runFor(3300);
    await expect(pet).toHaveAttribute('data-activity','walk');
    await expect(pet.locator('img')).toHaveCount(2);
    await page.clock.runFor(1400);
    expect((await pet.boundingBox())!.x).toBeLessThan(start.x);
    const opacity=await pet.locator('img').evaluateAll(imgs=>imgs.map(img=>getComputedStyle(img).opacity));
    expect(opacity.sort()).toEqual(['0','1']);
    await page.screenshot({path:info.outputPath('walking.png')});
    await page.clock.runFor(2800);await expect(pet).toHaveAttribute('data-activity','wave');
    await page.clock.runFor(2600);await expect(pet).toHaveAttribute('data-activity','rest');
    await page.clock.runFor(2400);await expect(pet).toHaveAttribute('data-activity','sleep');
    await expect(pet.locator('img')).toHaveAttribute('src',/sleep/);
    await page.screenshot({path:info.outputPath('sleeping.png')});
    await page.clock.runFor(5200);await expect(pet).toHaveAttribute('data-activity','walk');
    await page.clock.runFor(4200);await expect(pet).toHaveAttribute('data-activity','joy');
    const bounds=(await pet.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(8);expect(bounds.x+bounds.width).toBeLessThanOrEqual(sample.width);
    await page.getByRole('button',{name:'마스코트 움직임 멈춤'}).click();
    await page.clock.runFor(20000);await expect(pet).toHaveAttribute('data-activity','joy');
    await page.getByRole('button',{name:/ 이동$/}).press('Enter');
    await expect(pet).toHaveAttribute('data-activity','wave');
    await page.screenshot({path:info.outputPath('greeting.png')});
  });
}
