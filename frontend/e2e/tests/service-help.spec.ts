import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1280]) {
  test(`service help and notice navigation ${width}px (public UI, synthetic API)`, async ({page, baseURL}, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({width, height:900});
    let chatCalls = 0;
    await page.route("**/*", async route => {
      if (new URL(route.request().url()).origin === new URL(baseURL).origin) return route.continue();
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() === "OPTIONS") return route.fulfill({status:204,headers:{"Access-Control-Allow-Origin":baseURL,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"content-type,x-browser-session,authorization","Access-Control-Allow-Methods":"GET,POST,OPTIONS"}});
      if (path === "/support/assistant") {
        chatCalls++;
        return route.fulfill({status:chatCalls === 2 ? 503 : 200,json:chatCalls === 2 ? {detail:"잠시 후 다시 시도해 주세요."} : {answer:"반려 시각부터 7일 안에 보완합니다.",links:[{title:"활동 보고서 안내",href:"/support/notices/activity-certification"}]},headers:{"Access-Control-Allow-Origin":baseURL,"Access-Control-Allow-Credentials":"true"}});
      }
      const json = path === "/posts" ? {items:[],total_pages:1,current_page:1} : [];
      return route.fulfill({json,headers:{"Access-Control-Allow-Origin":baseURL,"Access-Control-Allow-Credentials":"true"}});
    });
    await page.goto("/support/notices/community-guide");
    const trigger = page.getByRole("button", {name:"이용 안내 열기"});
    const before = (await trigger.boundingBox())!;
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    expect((await trigger.boundingBox())!.y).toBe(before.y);
    await trigger.focus(); await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {name:"모여용 이용 도우미"});
    await expect(dialog).toBeVisible();
    for (const topic of ["생활 의견", "동네 이야기", "오늘의 뉴스", "지역 참여"]) {
      await dialog.getByRole("button", {name:`${topic} 사용 방법`}).click();
      await expect(dialog.getByRole("heading", {name:`${topic} 사용 방법`})).toBeVisible();
      await expect(dialog.getByRole("link", {name:"자세한 안내 보기 →"})).toBeVisible();
    }
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.x >= 0 && bounds.x + bounds.width <= width && bounds.y >= 0 && bounds.y + bounds.height <= 900).toBeTruthy();
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath(`help-${width}.png`)});
    await dialog.getByLabel("이용 방법 물어보기").fill("보고서가 반려됐어요");
    await dialog.getByRole("button", {name:"보내기"}).click();
    await expect(dialog.getByText("반려 시각부터 7일 안에 보완합니다.")).toBeVisible();
    await dialog.getByLabel("이용 방법 물어보기").fill("언제까지인가요?");
    await dialog.getByRole("button", {name:"보내기"}).click();
    await expect(dialog.getByRole("alert")).toContainText("잠시 후 다시 시도");
    await expect(dialog.getByLabel("이용 방법 물어보기")).toHaveValue("언제까지인가요?");
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath(`chat-${width}.png`)});
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
    await trigger.click();
    await page.getByRole("button", {name:"생활 의견 사용 방법"}).click();
    await page.getByRole("link", {name:"자세한 안내 보기 →"}).click();
    await expect(page).toHaveURL(/community-guide#issue$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", {name:"생활 의견 · 불편에서 해결까지"})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath(`notice-${width}.png`)});
    await page.goto("/volunteers");
    const guide = page.locator(".board-guide");
    await expect(guide.getByRole("link", {name:"[필독] 지역 참여 안내 →"})).toBeVisible();
    expect(await guide.getByRole("link").evaluate(node => getComputedStyle(node).fontSize)).toBe(await guide.locator("span").evaluate(node => getComputedStyle(node).fontSize));
    await guide.screenshot({path:info.outputPath(`activity-guide-${width}.png`)});
    await page.goto("/posts?tab=ISSUE");
    await expect(page.getByRole("link", {name:"[필독] 동네 소식 안내 →"})).toHaveAttribute("href", "/support/notices/community-guide#issue");
  });
}
