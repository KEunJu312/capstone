import { test, expect, type Locator } from "@playwright/test";

for (const width of [320, 390, 1366]) {
  test(`dialog spacing, wrapped warning and form ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 768 });
    await page.addInitScript(() => localStorage.setItem("token", "synthetic-session-marker"));
    const writes: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === new URL(baseURL).origin) return route.continue();
      const headers = { "Access-Control-Allow-Origin": baseURL, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.method() !== "GET") writes.push(`${request.method()} ${url.pathname}`);
      const fixtures: Record<string, unknown> = {
        "/users/me": { id: 7, nickname: "화면 점검", email: "layout@example.test", is_admin: false, role: "RESIDENT", region_id: 1, total_point: 100, is_phone_verified: true, is_residence_verified: true },
        "/regions": [{ id: 1, name: "경기도 용인시 기흥구" }],
        "/community/dragon-status": { current_dragon_point: 150 },
        "/missions/daily": { mission: null, verification: null },
        "/account/verification-options": { phone_enabled: false, residence_enabled: false },
        "/messages/unread-count": { unread_count: 0 },
        "/posts": { items: [], total_pages: 1, current_page: 1 },
      };
      return route.fulfill({ json: fixtures[url.pathname] ?? [], headers });
    });
    const checkSpacing = async (dialog: Locator) => {
      await expect(dialog).toBeVisible();
      const layout = await dialog.evaluate(node => {
        const header = node.querySelector(".ui-dialog-header")!;
        const body = node.querySelector(".ui-dialog-body")!;
        const first = body.firstElementChild!;
        const title = header.querySelector("h2")!;
        const buttons = [...node.querySelectorAll<HTMLElement>(".ui-dialog-footer > .ui-button")];
        return {
          top: first.getBoundingClientRect().top - header.getBoundingClientRect().bottom,
          bottom: body.getBoundingClientRect().bottom - first.getBoundingClientRect().bottom,
          left: first.getBoundingClientRect().left - title.getBoundingClientRect().left,
          overflow: body.scrollWidth > body.clientWidth || node.scrollWidth > node.clientWidth,
          buttons: buttons.map(button => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height, line: getComputedStyle(button).lineHeight, padding: getComputedStyle(button).padding })),
        };
      });
      expect(layout.top).toBeGreaterThanOrEqual(20);
      expect(Math.abs(layout.left)).toBeLessThanOrEqual(1);
      expect(layout.overflow).toBe(false);
      if (layout.buttons.length) {
        expect(Math.abs(layout.top - layout.bottom)).toBeLessThanOrEqual(1);
        expect(layout.buttons[0].height).toBeGreaterThanOrEqual(48);
        expect(layout.buttons[0]).toEqual(layout.buttons[1]);
      }
    };
    await page.goto("/mypage");
    const logout = page.getByRole("button", { name: "로그아웃", exact: true });
    await logout.click();
    const confirm = page.getByRole("alertdialog", { name: "로그아웃" });
    await checkSpacing(confirm);
    await expect(confirm.getByRole("button", { name: "취소" })).toBeFocused();
    await confirm.screenshot({ path: info.outputPath(`logout-${width}.png`) });
    await page.keyboard.press("Escape");
    await expect(confirm).toHaveCount(0);
    await expect(logout).toBeFocused();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("token"))).toBe("synthetic-session-marker");

    await page.goto("/support/withdraw");
    await page.getByRole("radio", { name: "기타", exact: true }).check();
    await page.getByRole("textbox", { name: "기타 사유" }).fill("화면 배치 테스트");
    await page.getByRole("checkbox").check();
    await page.getByRole("textbox", { name: "확인을 위해 ‘탈퇴’를 입력해주세요" }).fill("탈퇴");
    await page.getByRole("button", { name: "회원 탈퇴하기" }).click();
    const warning = page.getByRole("alertdialog", { name: "회원 탈퇴", exact: true });
    await checkSpacing(warning);
    await warning.screenshot({ path: info.outputPath(`warning-${width}.png`) });
    await warning.getByRole("button", { name: "취소" }).click();
    await expect(warning).toHaveCount(0);

    await page.goto("/posts");
    await page.getByRole("button", { name: "지역 선택", exact: true }).click();
    const region = page.getByRole("dialog", { name: "조회 지역 선택" });
    await checkSpacing(region);
    await region.getByRole("combobox", { name: "구", exact: true }).selectOption("수지구");
    await region.getByRole("button", { name: "이 지역으로 보기" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("수지구 동네 소식");
    await page.getByRole("button", { name: "글쓰기", exact: true }).click();
    const writing = page.getByRole("dialog", { name: "글쓰기", exact: true });
    await checkSpacing(writing);
    await expect(writing.getByLabel("제목", { exact: true })).toBeFocused();
    await writing.getByRole("combobox", { name: "게시판 분류" }).selectOption("ISSUE");
    const gap = await writing.evaluate(node => {
      const guide = node.querySelector(".issue-callout")!.getBoundingClientRect();
      return node.querySelector(".post-upload")!.getBoundingClientRect().top - guide.bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(24);
    await writing.locator(".post-upload").scrollIntoViewIfNeeded();
    await writing.screenshot({ path: info.outputPath(`issue-upload-${width}.png`) });
    const body = writing.locator(".ui-dialog-body");
    expect(await body.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
    await writing.getByRole("button", { name: "닫기", exact: true }).first().click();
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
  });
}
