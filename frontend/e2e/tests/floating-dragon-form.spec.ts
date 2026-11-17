import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1280]) {
  test(`floating mascot does not intercept comment submission at ${width}px (synthetic API)`, async ({ page, baseURL }) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript(() => localStorage.setItem("token", "local-pet-fixture"));
    let submissions = 0;
    let comment: Record<string, unknown> | null = null;
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL!).origin && !url.pathname.startsWith("/api-fixture")) return route.continue();
      if (route.request().method() === "OPTIONS") return route.fulfill({status:204,headers:{"Access-Control-Allow-Origin":baseURL!,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"content-type,x-browser-session,authorization","Access-Control-Allow-Methods":"GET,POST,OPTIONS"}});
      const path = new URL(route.request().url()).pathname.replace("/api-fixture", "");
      let json: unknown = [];
      if (path === "/account/pet") json = {appearance:null};
      if (path === "/users/me") json = { id: 7, is_admin: false };
      else if (path === "/community/dragon-status") json = { current_dragon_point: 20 };
      else if (path === "/posts/1") json = { id: 1, title: "펫 알림 점검", content: "댓글 버튼과 겹쳐도 등록할 수 있습니다.", user_id: 8, post_type: "GENERAL", created_at: "2026-11-10T00:00:00Z", author_nickname: "점검 사용자" };
      else if (path.endsWith("/comment-page")) json = { items: comment ? [comment] : [], total: comment ? 1 : 0, total_pages: 1, current_page: 1, page_size: 6 };
      else if (path.endsWith("/like/status")) json = { liked: false, like_count: 0 };
      else if (path.endsWith("/follow/status")) json = { following: false, scrap_count: 0 };
      else if (path === "/posts/1/comments" && route.request().method() === "POST") {
        submissions++;
        json = { id: 1, content: route.request().postDataJSON().content, author_nickname: "점검 사용자", created_at: "2026-11-10T00:00:00Z", parent_id: null, reply_to: null, deleted: false, is_owner: true, can_delete: true };
        comment = json as Record<string, unknown>;
      }
      return route.fulfill({ json, headers: {"Access-Control-Allow-Origin":baseURL!,"Access-Control-Allow-Credentials":"true"} });
    });
    await page.goto("/posts/detail?id=1");
    const submit = page.getByRole("button", { name: "댓글 등록", exact: true });
    await submit.scrollIntoViewIfNeeded();
    const target = (await submit.boundingBox())!;
    const handle = page.getByRole("button", { name: "신비한 용의 알 이동", exact: true });
    const image = (await handle.boundingBox())!;
    const widget = page.getByRole("region", { name: "화면 마스코트", exact: true });
    const current = (await widget.boundingBox())!;
    const center = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
    const x = Math.min(width - 152, center.x - 20), y = Math.min(650, center.y - 8);
    await page.mouse.move(image.x + 50, image.y + 50); await page.mouse.down();
    await page.mouse.move(x + image.x + 50 - current.x, y + image.y + 50 - current.y, { steps: 8 }); await page.mouse.up();
    await expect.poll(() => submit.evaluate((node, point) => document.elementFromPoint(point.x, point.y)?.closest("button") === node, center)).toBe(true);
    await page.getByPlaceholder("따뜻한 댓글을 남겨주세요.").fill("댓글 등록 점검");
    await submit.click();
    await expect.poll(() => submissions).toBe(1);
    await expect(page.getByText("댓글 등록 점검", { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder("따뜻한 댓글을 남겨주세요.")).toBeEmpty();
  });
}

