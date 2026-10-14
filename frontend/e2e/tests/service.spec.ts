import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import path from "node:path";

const testEmail = process.env.E2E_TEST_EMAIL;
const presentationVideo = process.env.E2E_PRESENTATION_VIDEO === "1";

async function showPresentationCaption(
  page: Page,
  title: string,
  detail: string,
  pauseMs = 1600,
) {
  if (!presentationVideo) return;

  await page.evaluate(
    ({ title, detail }) => {
      let banner = document.getElementById("presentation-demo-caption");
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "presentation-demo-caption";
        banner.setAttribute("aria-hidden", "true");
        banner.style.cssText =
          "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;" +
          "box-sizing:border-box;padding:16px 36px 20px;color:#fff;" +
          "background:linear-gradient(90deg,rgba(8,32,74,.97),rgba(18,105,156,.94));" +
          "font-family:Arial,'Malgun Gothic',sans-serif;pointer-events:none;" +
          "box-shadow:0 -4px 24px rgba(0,0,0,.2)";
        document.body.appendChild(banner);
      }

      const eyebrow = document.createElement("div");
      eyebrow.textContent = "우리동네 ON  |  시스템 테스트";
      eyebrow.style.cssText = "font-size:14px;font-weight:700;opacity:.82;margin-bottom:5px";
      const heading = document.createElement("div");
      heading.textContent = title;
      heading.style.cssText = "font-size:25px;font-weight:700;margin-bottom:4px";
      const description = document.createElement("div");
      description.textContent = detail;
      description.style.cssText = "font-size:16px;line-height:1.4;opacity:.94";
      banner.replaceChildren(eyebrow, heading, description);
    },
    { title, detail },
  );
  await page.waitForTimeout(pauseMs);
}

test("invalid login displays the API error without authenticating", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder("이메일 주소").fill("missing-account@example.test");
  await page.getByPlaceholder("비밀번호").fill("Not-a-real-password-123!");
  await page.getByRole("button", { name: "로그인", exact: true }).click();

  await expect(page.getByText("이메일 또는 비밀번호가 올바르지 않습니다.")).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("token"))).toBeNull();

  await page.screenshot({
    path: path.resolve(process.cwd(), "..", "docs", "testing", "모여용_E2E_로그인오류.png"),
    fullPage: true,
  });
});

test("resident signs up, logs in, and publishes a post through the live service", async ({
  page,
}) => {
  test.skip(!testEmail, "Run through frontend/e2e/run-e2e.ps1 to allocate and clean up a test account.");

  const password = "Test-password-123!";
  const nickname = "E2E 테스트 주민";
  const postTitle = `E2E 동네 소식 ${Date.now()}`;

  await page.goto("/signup");
  await showPresentationCaption(
    page,
    "주민 서비스 시스템 테스트",
    "회원가입부터 동네 소식 게시까지 실제 화면의 흐름을 확인합니다.",
    2600,
  );
  const regionsResponse = await page.request.get("http://127.0.0.1:18000/regions");
  expect(regionsResponse.ok()).toBeTruthy();
  const regions = (await regionsResponse.json()) as Array<{ id: number; name: string }>;
  expect(regions.length).toBeGreaterThan(0);

  await showPresentationCaption(
    page,
    "1. 주민 회원가입",
    "약관에 동의하고 동네와 닉네임을 입력해 계정을 만듭니다.",
  );
  await page.getByPlaceholder("이메일 주소").fill(testEmail!);
  await page.getByPlaceholder("비밀번호", { exact: true }).fill(password);
  await page.getByPlaceholder("비밀번호 확인").fill(password);
  await page.getByLabel("[필수] 서비스 이용약관 동의").check();
  await page.getByLabel("[필수] 개인정보 수집 및 이용 동의").check();
  await page.getByRole("button", { name: "다음 단계로" }).click();
  await page.getByPlaceholder("예: 기흥구보안관").fill(nickname);
  await page.locator("select").selectOption(String(regions[0].id));
  await page.getByRole("button", { name: "가입 완료" }).click();
  await expect(page.getByRole("heading", { name: `${nickname} 님, 환영합니다!` })).toBeVisible();
  await showPresentationCaption(
    page,
    "가입 완료",
    "회원가입 요청이 처리되고 환영 화면이 표시됩니다.",
  );

  await page.getByRole("link", { name: "로그인하고 시작하기" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await showPresentationCaption(
    page,
    "2. 로그인과 인증",
    "가입한 계정으로 로그인해 인증 후 메인 화면으로 이동합니다.",
  );
  await page.getByPlaceholder("이메일 주소").fill(testEmail!);
  await page.getByPlaceholder("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect
    .poll(() => page.evaluate(() => Boolean(window.localStorage.getItem("token"))))
    .toBe(true);
  await showPresentationCaption(
    page,
    "로그인 성공",
    "인증 토큰을 확인하고 실제 사용자 세션으로 게시글 작성 단계에 진입합니다.",
  );

  await page.goto("/posts");
  await showPresentationCaption(
    page,
    "3. 동네 게시글 작성",
    "로그인한 주민이 이웃과 나눌 동네 소식을 작성합니다.",
  );
  await page.getByRole("button", { name: /이웃들과 나누고 싶은 소식/ }).click();
  await page.getByPlaceholder("게시글의 제목을 입력해 주세요.").fill(postTitle);
  await page
    .getByPlaceholder("동네 이웃에게 전할 따뜻한 소식이나 질문을 적어주세요.")
    .fill("실제 화면에서 작성해 실제 API와 PostgreSQL에 저장되는지 확인합니다.");
  await showPresentationCaption(
    page,
    "게시글 등록 요청",
    "화면에서 등록한 내용이 백엔드 API로 전달됩니다.",
  );
  await page.getByRole("button", { name: "게시글 등록하기" }).click();
  await expect(page.getByRole("heading", { name: postTitle })).toBeVisible();
  await showPresentationCaption(
    page,
    "등록 완료 · 목록 반영 확인",
    "API 처리 후 새 글이 실제 목록에 표시되는 것을 확인했습니다.",
    3600,
  );

  await page.screenshot({
    path: path.resolve(process.cwd(), "..", "docs", "testing", "모여용_E2E_게시글작성.png"),
    fullPage: true,
  });
});