import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1280]) {
  test(`issue draft restart and outcome workflow ${width}px (synthetic API)`, async ({ page, baseURL }, info) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("Local preview only");
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("token", "synthetic-session-marker"));
    let outcome: Record<string, unknown> | null = null, reminder = false, assistantCalls = 0;
    const submissions: Record<string, unknown>[] = [];
    let contribution: Record<string, unknown> | null = null;
    const post = { id: 1, title: "공원 입구 쓰레기", content: "산책길 통행이 불편합니다.", user_id: 7, is_owner: true, region_id: 1, post_type: "ISSUE", issue_status: "REVIEW", is_notice: false, created_at: "2026-01-01T00:00:00", author_nickname: "시연 참여자" };
    const brief = { location: "기흥구 공원 입구", observed_on: "2026-01-01", affected: "산책하는 주민", desired_change: "수거 주기 검토", revision: 1 };
    await page.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === new URL(baseURL!).origin && !url.pathname.startsWith("/api-fixture")) return route.continue();
      const path = url.pathname.replace("/api-fixture", "");
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": baseURL!, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "content-type,x-browser-session,authorization", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" } });
      let json: unknown = [];
      if (path === "/users/me") json = { id: 7, is_admin: true, nickname: "시연 참여자", region_id: 1, is_phone_verified: true, is_residence_verified: true };
      else if (path === "/community/dragon-status") json = { current_dragon_point: 20 };
      else if (path === "/regions") json = [{ id: 1, name: "기흥구" }];
      else if (path === "/posts") json = { items: [post], total_pages: 1, current_page: 1 };
      else if (path === "/posts/1") json = post;
      else if (path.endsWith("/workspace")) json = { brief, can_edit: true, can_contribute: true, counts: { EXPERIENCE: 0, EVIDENCE: 0, ALTERNATIVE: 0, CONCERN: 0 }, participant_count: 0, total: 0, items: contribution ? [contribution] : [], mine: contribution ? [contribution] : [] };
      else if (path.includes("/workspace/contributions/")) {
        contribution = { ...req.postDataJSON(), kind: path.split("/").at(-1), id: 1, mine: true, can_delete: true }; json = contribution;
      }
      else if (path.endsWith("/proposal/assistant")) {
        assistantCalls++;
        const proposal = req.postDataJSON().kind === "proposal";
        json = { fingerprint: "b".repeat(64), mode: "basic", notice: "기본 작성 도우미로 정리했습니다.", question: null,
          draft: { title: post.title, body: proposal ? "제안제목\n수거 주기 개선\n\n개요\n반복 발생 개선\n\n현황 및 문제점\n통행 불편\n\n개선방안\n수거 주기 검토\n\n기대효과\n예상: 통행 개선\n\n조치사항\n담당기관 검토 필요" : "발생 장소: 기흥구 공원 입구\n수거 주기 검토를 요청합니다.", request_is_default: false },
          destination: proposal ? { kind: "proposal", title: "용인시 시민제안 안내", url: "https://www.yongin.go.kr/citizen/proposal/BD_selectProposalReq.do?mCode=PC001", reason: "정책 개선", form: {name:"용인시 제안제도 운영 조례 시행규칙 별지 제1호서식", version:"2023.7.31. 개정", source_url:"https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=1842225", download_url:"/forms/yongin-citizen-proposal-20230731.hwp"} } : { kind: "complaint", title: "용인시 민원신청 안내", url: "https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do", reason: "현장 확인 요청" } };
        if (!proposal && req.postDataJSON().skipped_fields.length < 2) {
          const field = req.postDataJSON().skipped_fields.length ? "observed_on" : "location";
          json = { ...(json as Record<string, unknown>), draft: null, question: { field, text: field === "location" ? "어느 장소인가요?" : "언제 확인했나요?" } };
        }
      }
      else if (path.endsWith("/proposal/submission-text")) json = { ...req.postDataJSON(), text: "제출 초안" };
      else if (path.endsWith("/outcomes")) {
        if (req.method() === "POST") { outcome = { ...req.postDataJSON(), id: 1, can_check: false, checks: [], check_count: 0 }; json = { id: 1 }; }
        else json = { can_edit: true, reminder_opt_in: reminder, total: outcome ? 1 : 0, items: outcome ? [outcome] : [] };
      }
      else if (path.endsWith("/workspace/reminder")) { reminder = req.postDataJSON().enabled; json = { enabled: reminder }; }
      else if (path.endsWith("/workspace/submissions")) {
        if (req.method() === "POST") submissions.push({id:submissions.length+1,...req.postDataJSON()});
        json = {can_edit:true,total:submissions.length,items:submissions};
      }
      else if (path.endsWith("/comment-page")) json = {items:[],total:0,current_page:1,total_pages:1,page_size:6};
      else if (path.endsWith("/like/status")) json = { liked: false, like_count: 0 };
      else if (path.endsWith("/follow/status")) json = { following: false, scrap_count: 0 };
      else if (path === "/account/verification-options") json = { phone_enabled: true, residence_enabled: true };
      return route.fulfill({ json, headers: { "Access-Control-Allow-Origin": baseURL!, "Access-Control-Allow-Credentials": "true" } });
    });
    await page.goto("/posts?tab=ISSUE");
    await page.getByRole("button", { name: "글쓰기" }).click();
    const category = page.getByLabel("게시판 분류");
    if (await category.count()) await category.selectOption("ISSUE");
    await page.getByPlaceholder("게시물의 제목을 입력해 주세요.").fill("공원 입구 쓰레기");
    await page.getByPlaceholder("어떤 일이 있었고, 어떤 점이 불편했나요?").fill("산책길 통행이 불편합니다.");
    await page.getByLabel("장소·날짜·요청 사항 추가 (선택)").check();
    await page.getByLabel("발생 장소", { exact: true }).fill("기흥구 공원 입구");
    await page.getByLabel("발생·확인 날짜", { exact: true }).fill("2026-01-01");
    await page.getByText("건의할 내용을 더 적고 싶어요", { exact: false }).click();
    await page.getByLabel("원하는 변화 (선택)").fill("수거 주기 검토");
    await expect(page.getByText("생활 의견으로 공개됩니다")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: info.outputPath(`compose-${width}.png`), fullPage: true });
    await page.getByText("생활 의견으로 공개됩니다", { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`compose-viewport-${width}.png`) });
    await page.goto("/posts/detail?id=1");
    const controls = page.locator('.issue-admin-panel');
    await expect(controls).toBeVisible();
    for (const element of await controls.locator('h3, p, textarea, select').all()) {
      const contrast = await element.evaluate(node => {
        const rgb = (value: string) => value.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const luminance = (value: string) => rgb(value).map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4).reduce((sum, n, i) => sum + n * [.2126,.7152,.0722][i], 0);
        let parent: Element | null = node;
        while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement;
        const a = luminance(getComputedStyle(node).color), b = luminance(parent ? getComputedStyle(parent).backgroundColor : 'rgb(255,255,255)');
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    }
    const ownerActions = page.locator('.detail-owner-actions');
    await expect(ownerActions.getByRole('button', { name: '수정', exact: true })).toBeVisible();
    const boxes = await ownerActions.getByRole('button').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { x:r.x, right:r.right, height:r.height, top:r.top }; }));
    expect(boxes.every(b => b.x >= 0 && b.right <= width && b.height >= 44)).toBe(true);
    expect(boxes[0].top).toBe(boxes[1].top);
    await controls.screenshot({ path: info.outputPath(`admin-controls-${width}.png`) });
    const journey = page.getByRole("navigation", {name:"문제 해결 순서"});
    await expect(journey.getByRole("button", {name:"의견 모으기"})).toHaveAttribute("aria-current", "step");
    await expect(page.getByLabel("의견 내용", {exact:true})).toBeHidden();
    await page.getByRole("region", {name:"함께 만드는 지역 제안",exact:true}).evaluate(node=>node.scrollIntoView({block:"start"}));
    await page.getByRole("region", {name:"함께 만드는 지역 제안",exact:true}).screenshot({path:info.outputPath(`overview-${width}.png`)});
    await page.getByRole("button", {name:"의견 보태기"}).click();
    await page.getByLabel("의견 내용", {exact:true}).fill("보행할 때 같은 불편을 겪었습니다.");
    await page.getByRole("heading", {name:"함께 만드는 지역 제안"}).scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath(`journey-${width}.png`)});
    const bounds = await journey.getByRole("button").evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height};}));
    expect(bounds.every(r=>r.height>=48)).toBeTruthy();
    expect(Math.max(...bounds.map(r=>r.width))-Math.min(...bounds.map(r=>r.width))).toBeLessThanOrEqual(1);
    expect(bounds[0].y).toBe(bounds[1].y); expect(bounds[2].y).toBe(bounds[3].y);
    await page.getByRole("button", {name:"제출 준비하기",exact:true}).click();
    await expect(page.getByRole("region", {name:"화면 마스코트",exact:true})).toBeHidden();
    const banner = (await page.getByRole("banner").boundingBox())!;
    expect((await journey.boundingBox())!.y).toBeGreaterThanOrEqual(banner.y + banner.height);
    await expect(page.getByRole("button", { name: "문제 정보 수정" })).toBeHidden();
    await page.getByRole("button", { name: "제출 초안 만들기" }).click();
    await expect(page.getByLabel("어느 장소인가요?")).toBeVisible();
    await page.getByRole("button", {name:"이 질문 건너뛰기"}).click();
    await expect(page.getByLabel("언제 확인했나요?")).toBeVisible();
    await page.getByRole("button", {name:"이 질문 건너뛰기"}).click();
    await expect(page.getByLabel("제출 본문")).toContainText("수거 주기");
    await expect(page.getByRole("article", {name:"초안 미리보기"})).toBeVisible();
    await expect(page.getByLabel("제출 본문")).toBeHidden();
    await page.getByRole("button", {name:"내용 수정", exact:true}).click();
    await page.getByLabel("제출 본문").fill("공원 입구 청소 주기를 검토해 주세요.");
    await page.getByRole("button", {name:"수정 마치기"}).click();
    await page.getByRole("region", {name:"함께 만드는 지역 제안",exact:true}).evaluate(node=>node.scrollIntoView({block:"start"}));
    await page.screenshot({path:info.outputPath(`draft-preview-${width}.png`)});
    await journey.getByRole("button", {name:"의견 모으기"}).click();
    await expect(page.getByRole("textbox", {name:"의견 내용",exact:true})).toHaveValue("보행할 때 같은 불편을 겪었습니다.");
    await journey.getByRole("button", {name:"제출 준비",exact:true}).click();
    await expect(page.getByLabel("제출 본문")).toHaveValue("공원 입구 청소 주기를 검토해 주세요.");
    expect(assistantCalls).toBe(3);
    await expect(page.getByRole("button", { name: "본문 복사" })).toHaveCount(0);
    await expect(page.getByRole("region", {name:"제출용 문안"}).getByRole("checkbox")).toHaveCount(0);
    await page.getByRole("button", {name:"확인하고 접수처 보기"}).click();
    await expect(page.getByRole("button", { name: "본문 복사" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "제출용 파일 (.txt)" })).toBeHidden();
    await expect(page.getByRole("link", { name: "용인시 민원신청 안내 ↗" })).toHaveAttribute("href", /yongin.go.kr/);
    await page.getByRole("heading", { name: "접수처는 국민신문고입니다" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`assistant-${width}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.getByRole("button", {name:"접수를 마쳤다면 기록 남기기"}).click();
    await expect(page.getByText("아직 접수·답변 기록이 없습니다.", {exact:true})).toBeVisible();
    expect(submissions).toHaveLength(0);
    const emptyBox = (await page.getByText("아직 접수·답변 기록이 없습니다.", {exact:true}).boundingBox())!;
    const recordButton = (await page.getByRole("button", {name:"진행 기록 저장"}).boundingBox())!;
    expect(emptyBox.y).toBeGreaterThan(recordButton.y + recordButton.height);
    await journey.getByRole("button", {name:"제출 준비",exact:true}).click();
    await page.getByRole("button", {name:"처음부터 다시 작성"}).click();
    await expect(page.getByRole("group", {name:"초안 다시 시작 확인"})).toBeFocused();
    await page.getByRole("button", {name:"다시 시작", exact:true}).click();
    await expect(page.getByRole("heading", {name:"내 의견을 용인시에 전달하기"})).toBeFocused();
    await expect(page.getByRole("button", {name:"제출 초안 만들기"})).toBeVisible();
    await expect(page.getByRole("article", {name:"초안 미리보기"})).toHaveCount(0);
    expect(assistantCalls).toBe(3);
    await page.getByText("접수 유형 변경", {exact:true}).click();
    await page.getByLabel("접수 유형", {exact:true}).selectOption("proposal");
    await page.getByRole("button", {name:"제출 초안 만들기"}).click();
    await expect(page.getByLabel("제출 본문")).toContainText("개선방안");
    await expect(page.getByRole("button", {name:"확인하고 접수처 보기"})).toBeEnabled();
    await expect(page.getByRole("region", {name:"제출용 문안"}).getByRole("checkbox")).toHaveCount(0);
    await page.getByRole("button", {name:"확인하고 접수처 보기"}).click();
    const beforeWidth = (await page.locator(".submission-destination").boundingBox())!.width;
    await page.getByText("서식·파일·다른 접수 방법", {exact:true}).click();
    expect(Math.abs((await page.locator(".submission-destination").boundingBox())!.width - beforeWidth)).toBeLessThanOrEqual(1);
    const downloadHeight = (await page.getByRole("link", {name:"용인시 제안서 원본 (.hwp)"}).boundingBox())!.height;
    expect(downloadHeight).toBeGreaterThanOrEqual(48);
    expect(downloadHeight).toBeLessThanOrEqual(80);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", {name:"용인시 제안서 원본 (.hwp)"}).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("yongin-citizen-proposal-20230731.hwp");
    expect(await download.failure()).toBeNull();
    await page.getByText("서식·파일·다른 접수 방법", {exact:true}).scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath(`official-form-${width}.png`)});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await expect(page.getByText("공동 검토·실행 계획 (선택)", {exact:true})).toHaveCount(0);
    await page.evaluate(() => { window.location.hash = "issue-outcomes"; });
    await expect(journey.getByRole("button", {name:"변화 확인"})).toHaveAttribute("aria-current", "step");
    await page.getByRole("button", { name: "변화 기록하기" }).click();
    for (const [label, value] of [["수행한 조치", "공원 입구 정리"], ["조치 전 관찰", "통행로에 쓰레기"], ["조치 후 관찰", "통행 가능"], ["결과 확인일", "2026-01-02"]]) await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel("다음 확인 예정일 (선택)").fill("2026-01-02");
    await page.getByRole("button", { name: "결과 기록 저장" }).click();
    await expect(page.getByText("통행 가능", { exact: true })).toBeVisible();
    await page.getByLabel("예정일에 재확인 알림 받기 (선택)").click();
    await expect(page.getByLabel("예정일에 재확인 알림 받기 (선택)")).toBeChecked();
    expect(reminder).toBe(true);
    const checkbox = (await page.getByLabel("예정일에 재확인 알림 받기 (선택)").boundingBox())!;
    const reminderNotice = (await page.getByRole("status").filter({hasText:"재확인 알림을 켰습니다"}).boundingBox())!;
    expect(reminderNotice.y).toBeGreaterThan(checkbox.y + checkbox.height);
    await expect(page.getByText("다음 확인 예정: 2026-01-02", {exact:true})).toBeVisible();
    await expect(page.getByText(/재확인 기록.*건/)).toHaveCount(0);
    await journey.getByRole("button", {name:"접수·답변"}).click();
    await page.getByLabel("기관·부서", {exact:true}).fill("시연 기관");
    await page.getByLabel("확인 날짜", {exact:true}).fill("2026-01-02");
    await page.getByLabel("요약", {exact:true}).fill("담당 부서에 수거 일정 검토를 요청했습니다.");
    await page.getByRole("button", {name:"진행 기록 저장"}).click();
    await expect(page.getByText("모여용에 진행 기록을 저장했습니다.")).toBeVisible();
    await expect(page.getByText("담당 부서에 수거 일정 검토를 요청했습니다.", {exact:true})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: info.outputPath(`workflow-${width}.png`), fullPage: true });
    await page.getByRole("button", {name:"변화 확인하기",exact:true}).click();
    await page.getByRole("heading", { name: "문제가 실제로 나아졌나요?" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`outcome-viewport-${width}.png`) });
    await journey.getByRole("button", {name:"제출 준비",exact:true}).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", {name:"제출 준비",exact:true})).toBeFocused();
    await page.getByRole("link", {name:"활동 후 변화 확인하기"}).click();
    await expect(journey.getByRole("button", {name:"변화 확인"})).toHaveAttribute("aria-current", "step");
    await journey.getByRole("button", {name:"제출 준비",exact:true}).click();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const overflow = await page.evaluate(() => [...document.querySelectorAll("main *")].filter(element => { const r=element.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1; }).map(element=>({tag:element.tagName,classes:element.className,width:element.getBoundingClientRect().width})).slice(0,12));
    expect(overflow).toEqual([]);
    await page.getByRole("region", {name:"제출 준비",exact:true}).scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath(`large-text-${width}.png`)});
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await journey.getByRole("button", {name:"의견 모으기"}).click();
    await page.getByLabel("확인 날짜 (필수)").fill("2026-01-01");
    await page.getByRole("button", {name:"내 의견 저장"}).click();
    await expect(page.getByRole("button", {name:"의견 보태기"})).toBeVisible();
    await page.getByRole("button", {name:"의견 보태기"}).click();
    await expect(page.getByLabel("의견 내용", {exact:true})).toHaveValue("");
    await expect(page.getByLabel("확인 날짜 (필수)")).toHaveValue("");
    await page.getByRole("button", {name:"의견 수정",exact:true}).click();
    await expect(page.getByRole("textbox", {name:"의견 내용",exact:true})).toHaveValue("보행할 때 같은 불편을 겪었습니다.");
    await page.getByText("원문에 보탠 문제 정보", {exact:true}).click();
    const briefSection = page.locator(".issue-brief-section");
    expect(await briefSection.evaluate(node => parseFloat(getComputedStyle(node).paddingTop))).toBeGreaterThanOrEqual(24);
    await briefSection.screenshot({path:info.outputPath(`brief-spacing-${width}.png`)});
  });
}
