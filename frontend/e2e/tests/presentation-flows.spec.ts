import { expect, test, type Page } from "@playwright/test";

const apiBase = process.env.NEXT_PUBLIC_API_URL!;
const adminEmail = process.env.E2E_ADMIN_EMAIL!;
const reviewerEmail = process.env.E2E_REVIEW_EMAIL!;
const residentEmail = process.env.E2E_RESIDENT_EMAIL!;
const password = "Presentation-demo-2026!";
const runId = process.env.E2E_VIDEO_RUN_ID!;
const missionTitle = `동네환경 실천 ${runId.slice(0, 8)}`;
const activityTitle = `우리동네 환경정리 ${runId.slice(0, 8)}`;
const postTitle = `지역참여 안전소식 ${runId.slice(0, 8)}`;
const couponName = `시연 모바일 쿠폰 ${runId.slice(0, 8)}`;
const recording = process.env.E2E_PRESENTATION_VIDEO === "1";

interface Mission {
  id: number;
  title: string;
  mission_date: string;
  is_active: boolean;
}

interface Volunteer {
  id: number;
  title: string;
  reward_point: number;
}

interface Coupon {
  id: number;
  user_id: number;
  name: string;
  remaining_balance: number;
}

interface AdminCertification {
  cert_id: number;
  volunteer_title: string;
  user_email: string;
  is_report: boolean;
}

async function showCaption(
  page: Page,
  title: string,
  detail: string,
  pauseMs = 2400,
) {
  if (!recording) return;

  await page.evaluate(
    ({ title, detail }) => {
      let banner = document.getElementById("presentation-demo-caption");
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "presentation-demo-caption";
        banner.setAttribute("aria-hidden", "true");
        banner.style.cssText =
          "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;" +
          "box-sizing:border-box;padding:18px 42px 22px;color:#fff;" +
          "background:linear-gradient(90deg,rgba(8,32,74,.97),rgba(18,105,156,.94));" +
          "font-family:Arial,'Malgun Gothic',sans-serif;pointer-events:none;" +
          "box-shadow:0 -4px 24px rgba(0,0,0,.2)";
        document.body.appendChild(banner);
      }

      const eyebrow = document.createElement("div");
      eyebrow.textContent = "우리동네 ON  |  실제 시스템 흐름";
      eyebrow.style.cssText = "font-size:16px;font-weight:700;opacity:.84;margin-bottom:7px";
      const heading = document.createElement("div");
      heading.textContent = title;
      heading.style.cssText = "font-size:29px;font-weight:700;margin-bottom:5px";
      const description = document.createElement("div");
      description.textContent = detail;
      description.style.cssText = "font-size:19px;line-height:1.45;opacity:.96";
      banner.replaceChildren(eyebrow, heading, description);
    },
    { title, detail },
  );
  await page.waitForTimeout(pauseMs);
}

async function typeAtNaturalSpeed(locator: ReturnType<Page["locator"]>, value: string) {
  await locator.click();
  await locator.pressSequentially(value, { delay: 62 });
  await locator.page().waitForTimeout(450);
}

async function makeDemoPhoto(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 540;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create the demo activity photo.");

    const sky = context.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, "#c8ecff");
    sky.addColorStop(0.62, "#f0f9e9");
    sky.addColorStop(0.63, "#7fc783");
    sky.addColorStop(1, "#489f68");
    context.fillStyle = sky;
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.fillStyle = "#5da86f";
    for (const [x, y, radius] of [[160, 245, 86], [795, 240, 102], [640, 295, 66]]) {
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
      context.fillRect(x - 13, y + 20, 26, 105);
    }

    context.strokeStyle = "#f0d2a7";
    context.lineWidth = 58;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(0, 440);
    context.bezierCurveTo(250, 388, 525, 488, 960, 408);
    context.stroke();

    context.fillStyle = "#245f99";
    context.beginPath();
    context.arc(469, 284, 39, 0, Math.PI * 2);
    context.fill();
    context.fillRect(433, 320, 72, 115);
    context.strokeStyle = "#245f99";
    context.lineWidth = 22;
    context.beginPath();
    context.moveTo(444, 343);
    context.lineTo(396, 397);
    context.moveTo(492, 345);
    context.lineTo(538, 391);
    context.moveTo(453, 427);
    context.lineTo(429, 486);
    context.moveTo(488, 427);
    context.lineTo(515, 486);
    context.stroke();

    context.fillStyle = "#efad49";
    context.fillRect(543, 380, 68, 74);
    context.fillStyle = "#fff";
    context.font = "700 26px Arial, 'Malgun Gothic', sans-serif";
    context.textAlign = "center";
    context.fillText("동네 환경정리 · 시연용 인증 사진", 480, 510);

    return canvas.toDataURL("image/png");
  });
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

async function loginThroughScreen(page: Page, email: string, role: "관리자" | "주민") {
  await page.goto("/login");
  await showCaption(
    page,
    `${role} 로그인`,
    "로그인 정보를 입력하고 인증이 완료될 때까지 실제 화면에서 기다립니다.",
    3000,
  );
  await typeAtNaturalSpeed(page.getByPlaceholder("이메일 주소"), email);
  await page.waitForTimeout(700);
  await typeAtNaturalSpeed(page.getByPlaceholder("비밀번호"), password);
  await showCaption(page, "계정 정보 확인", "입력된 계정을 확인한 뒤 로그인을 요청합니다.");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect
    .poll(() => page.evaluate(() => Boolean(localStorage.getItem("token"))))
    .toBe(true);
  await showCaption(page, `${role} 로그인 완료`, "인증된 계정으로 우리동네 ON 서비스에 접속했습니다.");
}

async function tokenFor(page: Page, email: string) {
  const response = await page.request.post(`${apiBase}/auth/login`, {
    data: { email, password },
  });
  expect(response.ok(), `Could not sign in the isolated E2E account ${email}`).toBeTruthy();
  return (await response.json()).access_token as string;
}

async function submitFormFile(
  page: Page,
  url: string,
  token: string,
  photo: Buffer,
  extraFields: Record<string, string> = {},
) {
  const response = await page.request.post(url, {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      ...extraFields,
      file: {
        name: "community-activity.png",
        mimeType: "image/png",
        buffer: photo,
      },
    },
  });
  expect(
    response.ok(),
    `The E2E evidence photo upload failed: ${response.status()} ${await response.text()}`,
  ).toBeTruthy();
}

test.describe.serial("presentation scenario flows", () => {
  test("admin-flow: mission review and official activity approval", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    test.skip(
      !recording,
      "Run through frontend/e2e/run-e2e.ps1 -PresentationFlows to create presentation videos.",
    );

    const photo = await makeDemoPhoto(page);
    const reviewerToken = await tokenFor(page, reviewerEmail);

    await loginThroughScreen(page, adminEmail, "관리자");
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "관리자 통합 대시보드" })).toBeVisible();
    await showCaption(
      page,
      "관리자 대시보드",
      "서비스 현황과 관리 메뉴에서 미션·참여활동·인증 심사를 시작합니다.",
    );

    await page.goto("/admin/missions");
    await expect(page.getByRole("heading", { name: "데일리 미션 관리" })).toBeVisible();
    const adminToken = await tokenFor(page, adminEmail);
    const missionListResponse = await page.request.get(`${apiBase}/missions/admin/list`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(missionListResponse.ok()).toBeTruthy();
    const existingMissions = (await missionListResponse.json()) as Mission[];
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
    }).format(new Date());
    const dateAlreadyReserved = existingMissions.some(
      (mission) => mission.mission_date === today,
    );
    const todayMission = existingMissions.find(
      (mission) => mission.mission_date === today && mission.is_active,
    );
    if (dateAlreadyReserved && !todayMission) {
      throw new Error(
        "An inactive mission already occupies today's slot, so no real resident verification can be submitted.",
      );
    }

    await page.getByRole("button", { name: "미션 등록 및 내역" }).click();
    await showCaption(
      page,
      "1. 데일리 미션 등록",
      "관리자가 실천 내용과 보상 포인트를 지정해 새 미션을 등록합니다.",
    );
    const reservedMissionDates = new Set(existingMissions.map((mission) => mission.mission_date));
    let missionDate = today;
    if (dateAlreadyReserved) {
      const nextAvailableDate = Array.from({ length: 365 }, (_, index) =>
        new Date(
          new Date(`${today}T12:00:00+09:00`).getTime() + (index + 1) * 86_400_000,
        )
          .toISOString()
          .slice(0, 10),
      ).find((date) => !reservedMissionDates.has(date));
      if (!nextAvailableDate) {
        throw new Error("Could not find an unreserved date for the presentation mission.");
      }
      missionDate = nextAvailableDate;
    }
    const missionDateInput = page.locator('input[type="date"]');
    await missionDateInput.fill(missionDate);
    await typeAtNaturalSpeed(
      page.getByPlaceholder("예: 텀블러 사용하기 🥤"),
      missionTitle,
    );
    await typeAtNaturalSpeed(
      page.getByPlaceholder("예: 개인 텀블러를 사용한 사진을 찍어주세요."),
      "우리 동네에서 환경을 실천하고 사진으로 인증해 주세요.",
    );
    await page.waitForTimeout(700);
    const missionCreation = page.waitForResponse(
      (response) =>
        response.url().endsWith("/missions/admin/create") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "미션 등록하기" }).click();
    const missionCreationResponse = await missionCreation;
    expect(
      missionCreationResponse.ok(),
      `Mission registration failed: ${missionCreationResponse.status()} ${await missionCreationResponse.text()}`,
    ).toBeTruthy();
    const createdMissionsResponse = await page.request.get(`${apiBase}/missions/admin/list`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(createdMissionsResponse.ok()).toBeTruthy();
    const createdMissions = (await createdMissionsResponse.json()) as Mission[];
    const createdMission = createdMissions.find((mission) => mission.title === missionTitle);
    expect(createdMission, "The mission registered through the UI should be persisted.").toBeTruthy();

    const reviewMissionId = todayMission?.id ?? createdMission!.id;
    await submitFormFile(
      page,
      `${apiBase}/missions/${reviewMissionId}/verify`,
      reviewerToken,
      photo,
    );

    await page.reload();
    await page.getByRole("button", { name: /사진 심사 대기열/ }).click();
    await expect(page.getByText(reviewerEmail)).toBeVisible();
    await expect(page.getByRole("img", { name: "인증사진" })).toBeVisible();
    await showCaption(
      page,
      "2. 인증 사진 확인",
      "심사 대기열에서 주민이 제출한 인증 사진과 대상 미션을 검토합니다.",
      3600,
    );
    const missionCard = page
      .locator("div")
      .filter({ has: page.getByText(reviewerEmail, { exact: true }) })
      .filter({ has: page.getByRole("button", { name: "승인 (포인트 지급)" }) })
      .last();
    const missionApproval = page.waitForResponse(
      (response) =>
        /\/missions\/verifications\/\d+\/approve$/.test(response.url()) &&
        response.request().method() === "POST",
    );
    await missionCard.getByRole("button", { name: "승인 (포인트 지급)" }).click();
    const missionApprovalResponse = await missionApproval;
    expect(
      missionApprovalResponse.ok(),
      `Mission approval failed: ${missionApprovalResponse.status()} ${await missionApprovalResponse.text()}`,
    ).toBeTruthy();
    const pendingMissionsResponse = await page.request.get(`${apiBase}/missions/verifications`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(pendingMissionsResponse.ok()).toBeTruthy();
    const pendingMissions = (await pendingMissionsResponse.json()) as Array<{
      user_email: string;
    }>;
    expect(pendingMissions.some((item) => item.user_email === reviewerEmail)).toBe(false);
    await showCaption(
      page,
      "미션 인증 승인",
      "관리자 승인 결과가 반영되고 주민에게 미션 포인트가 지급됩니다.",
    );

    await page.goto("/volunteers");
    await showCaption(
      page,
      "3. 지역참여 공식활동 등록",
      "지역참여 메뉴에서 모집 기간·장소·정원과 적립 포인트를 지정합니다.",
    );
    await page
      .getByRole("button", { name: "새로운 공식 활동을 등록해 보세요!" })
      .click();
    await typeAtNaturalSpeed(
      page.getByPlaceholder("공식 활동 제목을 입력해 주세요."),
      activityTitle,
    );
    await typeAtNaturalSpeed(page.getByPlaceholder("예: 기흥 호수공원"), "우리동네 중앙공원");
    await page.getByPlaceholder("예: 5", { exact: true }).fill("10");
    await page.getByPlaceholder("예: 50", { exact: true }).fill("300");
    const todayDate = new Date(new Date(`${today}T12:00:00+09:00`).getTime() - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const endDate = new Date(new Date(`${todayDate}T12:00:00+09:00`).getTime() + 3 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await page.locator('input[type="date"]').nth(0).fill(todayDate);
    await page.locator('input[type="date"]').nth(1).fill(endDate);
    await typeAtNaturalSpeed(
      page.getByPlaceholder("활동 일시, 준비물 등 상세 내용을 적어주세요."),
      "시연용 공식 환경정리 활동입니다. 참여 인증을 제출하면 300P를 적립합니다.",
    );
    await showCaption(
      page,
      "공식 활동 등록",
      "지역 주민이 신청할 공식 활동과 300P 보상을 게시합니다.",
    );
    await page.getByRole("button", { name: "공식 활동 등록" }).click();

    const activityListResponse = await page.request.get(
      `${apiBase}/volunteers?activity_type=OFFICIAL&search=${encodeURIComponent(activityTitle)}`,
    );
    expect(activityListResponse.ok()).toBeTruthy();
    const activityList = (await activityListResponse.json()) as { items: Volunteer[] };
    const activity = activityList.items.find((item) => item.title === activityTitle);
    expect(activity, "The official activity registered through the UI should be persisted.").toBeTruthy();

    const applicationResponse = await page.request.post(
      `${apiBase}/volunteers/${activity!.id}/apply`,
      { headers: { Authorization: `Bearer ${reviewerToken}` } },
    );
    expect(applicationResponse.ok()).toBeTruthy();
    await submitFormFile(
      page,
      `${apiBase}/volunteers/${activity!.id}/certifications`,
      reviewerToken,
      photo,
      { content: "공식 환경정리 활동에 참여하고 주변을 깨끗하게 정리했습니다." },
    );

    await page.goto("/mypage");
    await expect(page.getByRole("button", { name: /전체 인증 승인 관리/ })).toBeVisible();
    await page.getByRole("button", { name: /참여자 개별 인증/ }).click();
    await expect(page.getByText(activityTitle, { exact: false })).toBeVisible();
    await expect(page.getByText(reviewerEmail, { exact: false })).toBeVisible();
    await showCaption(
      page,
      "4. 관리자 마이페이지 인증 승인",
      "공식 활동 참여자의 사진과 활동 소감을 검토한 뒤 포인트 지급을 승인합니다.",
      3600,
    );
    const certificationApproval = page.waitForResponse(
      (response) =>
        /\/volunteers\/certifications\/\d+\/approve$/.test(response.url()) &&
        response.request().method() === "POST",
    );
    page.once("dialog", (dialog) => dialog.accept());
    await page
      .getByRole("button", { name: "승인하기 (포인트 지급)", exact: true })
      .click();
    const certificationApprovalResponse = await certificationApproval;
    expect(
      certificationApprovalResponse.ok(),
      `Official activity approval failed: ${certificationApprovalResponse.status()} ${await certificationApprovalResponse.text()}`,
    ).toBeTruthy();
    const remainingCertificationsResponse = await page.request.get(
      `${apiBase}/users/admin/certifications`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    expect(remainingCertificationsResponse.ok()).toBeTruthy();
    const remainingCertifications =
      (await remainingCertificationsResponse.json()) as AdminCertification[];
    expect(
      remainingCertifications.some(
        (item) => item.user_email === reviewerEmail && item.volunteer_title === activityTitle,
      ),
    ).toBe(false);
    await showCaption(
      page,
      "승인 완료 · 포인트 지급",
      "활동 인증이 승인되어 참여자 계정에 보상이 적립됩니다.",
      3200,
    );
  });

  test("resident-flow: regional participation, reward, coupon, and barcode", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    test.skip(
      !recording,
      "Run through frontend/e2e/run-e2e.ps1 -PresentationFlows to create presentation videos.",
    );

    const photo = await makeDemoPhoto(page);
    const residentToken = await tokenFor(page, residentEmail);
    const adminToken = await tokenFor(page, adminEmail);
    const activityResponse = await page.request.get(
      `${apiBase}/volunteers?activity_type=OFFICIAL&search=${encodeURIComponent(activityTitle)}`,
    );
    expect(activityResponse.ok()).toBeTruthy();
    const activities = (await activityResponse.json()) as { items: Volunteer[] };
    const activity = activities.items.find((item) => item.title === activityTitle);
    expect(activity, "Run the administrator workflow first to register the official activity.").toBeTruthy();
    expect(activity!.reward_point).toBe(300);

    await loginThroughScreen(page, residentEmail, "주민");

    await page.goto("/posts");
    await showCaption(
      page,
      "1. 지역참여 소식 나누기",
      "우리 동네 이웃에게 활동 소식을 게시글로 공유합니다.",
    );
    await page
      .getByRole("button", {
        name: "이웃들과 나누고 싶은 소식이나 의견을 작성해 보세요!",
      })
      .click();
    await typeAtNaturalSpeed(
      page.getByPlaceholder("게시글의 제목을 입력해 주세요."),
      postTitle,
    );
    await typeAtNaturalSpeed(
      page.getByPlaceholder("동네 이웃에게 전할 따뜻한 소식이나 질문을 적어주세요."),
      "주민 여러분, 이번 주말 우리 동네 중앙공원 환경정리 활동에 함께 참여해요.",
    );
    await showCaption(
      page,
      "동네 참여 게시글 작성",
      "게시글을 작성하고 지역 주민과 공식 활동 정보를 나눕니다.",
    );
    await page.getByRole("button", { name: "게시글 등록하기" }).click();
    await expect(page.getByRole("heading", { name: postTitle })).toBeVisible();
    await page.waitForTimeout(1700);

    await page.goto("/volunteers");
    await page.getByRole("button", { name: "🎁 공식 활동" }).click();
    await page
      .getByPlaceholder("참여하고 싶은 활동 제목을 검색해 보세요!")
      .fill(activityTitle);
    await page.getByRole("button", { name: "검색", exact: true }).click();
    await expect(page.getByText(activityTitle, { exact: true })).toBeVisible();
    await showCaption(
      page,
      "2. 공식 활동 신청",
      "등록된 지역 공식 활동과 지급 포인트를 확인하고 참여를 신청합니다.",
    );
    await page.getByRole("link", { name: "상세 보기 →" }).click();
    await expect(page.getByRole("heading", { name: activityTitle })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "참여 신청하기 ➔" }).click();
    await expect(page.getByRole("button", { name: "참여 취소하기" })).toBeVisible();
    await showCaption(
      page,
      "참여 신청 완료",
      "신청 내역이 등록되어 마이페이지에서 활동 인증을 제출할 수 있습니다.",
    );

    await page.goto("/mypage");
    await page.getByRole("button", { name: /나의 봉사/ }).click();
    await expect(page.getByRole("heading", { name: activityTitle })).toBeVisible();
    await showCaption(
      page,
      "3. 마이페이지에서 활동 인증",
      "신청한 공식 활동을 확인하고 참여 사진과 소감을 제출합니다.",
    );
    await page.getByRole("button", { name: "📷 참여자 인증하기" }).click();
    await page
      .locator('input[type="file"]')
      .setInputFiles({
        name: "community-activity.png",
        mimeType: "image/png",
        buffer: photo,
      });
    await typeAtNaturalSpeed(
      page.getByPlaceholder("활동 내용이나 소감을 적어주세요."),
      "중앙공원 산책로와 화단 주변을 정리하고 이웃들과 안전하게 활동했습니다.",
    );
    await showCaption(
      page,
      "활동 인증 제출",
      "현장에서 참여한 내용을 사진과 함께 관리자 심사에 제출합니다.",
    );
    await page.getByRole("button", { name: "인증 제출" }).click();
    await expect(page.getByText("인증글과 사진이 성공적으로 등록되었습니다!")).toBeVisible();
    await showCaption(
      page,
      "인증 제출 완료",
      "제출된 인증은 관리자가 확인한 뒤 포인트로 전환됩니다.",
    );

    const certificationsResponse = await page.request.get(
      `${apiBase}/users/admin/certifications`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    expect(certificationsResponse.ok()).toBeTruthy();
    const certifications = (await certificationsResponse.json()) as AdminCertification[];
    const residentCertification = certifications.find(
      (certification) =>
        !certification.is_report &&
        certification.user_email === residentEmail &&
        certification.volunteer_title === activityTitle,
    );
    expect(residentCertification, "The resident's pending activity certification should exist.").toBeTruthy();
    const approvalResponse = await page.request.post(
      `${apiBase}/volunteers/certifications/${residentCertification!.cert_id}/approve`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    expect(approvalResponse.ok()).toBeTruthy();

    await page.reload();
    await expect(page.getByText("사용 가능한 보유 포인트")).toBeVisible();
    await expect(page.getByText(/300\s*P/).first()).toBeVisible();
    await showCaption(
      page,
      "4. 인증 승인 · 300P 적립",
      "관리자 검토가 끝나 공식 활동 보상이 주민 계정에 적립됐습니다.",
      3200,
    );

    const productsResponse = await page.request.get(`${apiBase}/shop/products`);
    expect(productsResponse.ok()).toBeTruthy();
    const products = (await productsResponse.json()) as Array<{
      id: number;
      name: string;
      price: number;
      category: string;
    }>;
    const product = products.find(
      (item) => item.name === couponName && item.category === "MANUAL_COUPON",
    );
    expect(product, "The run-scoped presentation coupon should be available.").toBeTruthy();
    expect(product!.price).toBeLessThanOrEqual(300);

    await page.goto("/shop");
    await expect(page.getByRole("heading", { name: "스페셜 모바일 쿠폰" })).toBeVisible();
    const couponCard = page
      .getByText(couponName, { exact: true })
      .locator('xpath=ancestor::div[contains(@class,"group")][1]');
    await showCaption(
      page,
      "5. 포인트 상점에서 쿠폰 교환",
      "적립한 포인트로 모바일 쿠폰을 선택해 교환합니다.",
    );
    page.once("dialog", (dialog) => dialog.accept());
    await couponCard.getByRole("button", { name: "교환", exact: true }).click();
    await expect(
      page.getByText("교환되었습니다! 마이페이지 쿠폰함에서 확인하세요."),
    ).toBeVisible();
    await page.waitForTimeout(1800);

    const myCouponsResponse = await page.request.get(`${apiBase}/shop/my-coupons`, {
      headers: { Authorization: `Bearer ${residentToken}` },
    });
    expect(myCouponsResponse.ok()).toBeTruthy();
    const coupons = (await myCouponsResponse.json()) as Coupon[];
    const purchasedCoupon = coupons.find((coupon) => coupon.name === couponName);
    expect(purchasedCoupon).toBeTruthy();
    expect(purchasedCoupon!.remaining_balance).toBe(product!.price);

    await page.goto("/mypage");
    await page.getByRole("button", { name: /내 쿠폰함/ }).click();
    await expect(page.getByText(couponName, { exact: true })).toBeVisible();
    await expect(page.getByText(`잔액: ${product!.price.toLocaleString()}원`)).toBeVisible();
    await showCaption(
      page,
      "6. 내 쿠폰함에서 바코드 확인",
      "교환한 쿠폰의 발급 내역·잔액과 매장에서 제시할 바코드를 확인합니다.",
    );
    await page.getByRole("button", { name: "바코드 열기" }).click();
    const barcodeValue = `CPN-${purchasedCoupon!.user_id}-${purchasedCoupon!.id}`;
    await expect(page.getByText(barcodeValue)).toBeVisible();
    await expect(page.locator("svg rect").first()).toBeVisible();
    await showCaption(
      page,
      "사용 준비 완료",
      "쿠폰 잔액과 바코드가 표시되어 매장에서 사용할 수 있습니다.",
      5000,
    );
  });
});
