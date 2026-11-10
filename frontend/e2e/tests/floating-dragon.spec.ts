import { test, expect } from "@playwright/test";

for (const sample of [{ width: 1280, points: 0, stage: "신비한 용의 알" }, { width: 390, points: 100, stage: "깨어나는 아기 용" }, { width: 320, points: 500, stage: "활기찬 꼬마 용" }, { width: 1280, points: 2000, stage: "늠름한 어른 용" }]) {
  test(`mascot ${sample.stage} ${sample.width}px drag, restore and reduced motion (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width: sample.width, height: 850 });
    let requests = 0;
    await page.route("**/api-fixture/**", route => {
      const path = new URL(route.request().url()).pathname.replace("/api-fixture", "");
      let json: unknown = [];
      if (path === "/community/dragon-status") { requests++; json = { current_dragon_point: sample.points }; }
      else if (path === "/missions/daily") json = { mission: null, verification: null };
      else if (path === "/regions") json = [{ id: 1, name: "경기도 용인시 기흥구" }];
      else if (path.startsWith("/posts") || path.startsWith("/volunteers")) json = { items: [], total_pages: 1, current_page: 1 };
      return route.fulfill({ json });
    });
    await page.goto("/");
    const widget = page.getByRole("region", { name: "화면 마스코트", exact: true });
    const handle = page.getByRole("button", { name: sample.stage + " 이동", exact: true });
    await expect(handle).toBeVisible();
    await expect(handle.locator("img")).toHaveJSProperty("complete", true);
    const before = (await widget.boundingBox())!;
    await page.mouse.move(before.x + 52, before.y + 52); await page.mouse.down();
    await page.mouse.move(70, 400, { steps: 8 }); await page.mouse.up();
    const dragged = (await widget.boundingBox())!;
    expect(dragged.x).toBeLessThan(before.x); expect(dragged.x).toBeGreaterThanOrEqual(8);
    expect(dragged.y).toBeGreaterThanOrEqual(8);
    await handle.focus(); await handle.press("ArrowRight");
    expect((await widget.boundingBox())!.x).toBe(dragged.x + 10);
    await page.getByRole("button", { name: "마스코트 움직임 멈춤" }).click();
    await expect(handle.locator("img")).toHaveCSS("animation-play-state", "paused");
    await page.getByRole("button", { name: "마스코트 숨기기" }).click();
    await expect(widget).toBeHidden();
    await page.reload(); await expect(page.getByRole("button", { name: "화면 마스코트 다시 표시" })).toBeVisible();
    await expect(widget).toBeHidden();
    await page.getByRole("button", { name: "화면 마스코트 다시 표시" }).click();
    await expect(widget).toBeVisible();
    await page.getByRole("button", { name: "마스코트 움직임 재개" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(handle.locator("img")).toHaveCSS("animation-name", "none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(handle.locator("img")).not.toHaveCSS("animation-name", "none");
    await page.setViewportSize({ width: 320, height: 568 });
    const resized = (await widget.boundingBox())!;
    expect(resized.x + resized.width).toBeLessThanOrEqual(320);
    expect(resized.y + resized.height).toBeLessThanOrEqual(568);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const start = (await handle.boundingBox())!;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x + 50, y: start.y + 50 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200, y: 300 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect((await widget.boundingBox())!.x).not.toBe(start.x);
    expect(requests).toBe(2);
    await page.screenshot({ path: info.outputPath(`mascot-${sample.points}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto("/login");
    await page.getByPlaceholder("이메일 주소").focus();
    await expect(widget).toBeHidden();
    await page.getByRole("heading").first().click();
    await expect(widget).toBeVisible();
  });
}
