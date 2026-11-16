import { fireEvent, screen, waitFor } from "@testing-library/react";
import VolunteerPage from "../volunteers/page";
import VolunteerDetailPage from "../volunteers/[id]/ClientPage";
import {
  configureNavigation,
  jsonResponse,
  renderWithToast,
  setUserToken,
} from "../testUtils";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

describe("지역 참여", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    configureNavigation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("관리자도 활동 등록 시 생활 의견을 선택하고 연결 ID를 전송한다", async () => {
    setUserToken();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/comment-page?")) return Promise.resolve(jsonResponse({items:[],total:0,total_pages:1,current_page:1,page_size:6}));
      if (url.endsWith("/users/me")) return Promise.resolve(jsonResponse({ id: 7, is_admin: true }));
      if (url.endsWith("/regions")) return Promise.resolve(jsonResponse([]));
      if (url.includes("/posts?post_type=ISSUE")) return Promise.resolve(jsonResponse({ items: [{ id: 42, title: "공원 정리 문제", post_type: "ISSUE" }] }));
      if (url.endsWith("/volunteers") && init?.method === "POST") return Promise.resolve(jsonResponse({ id: 20 }));
      return Promise.resolve(jsonResponse({ items: [], total_pages: 1 }));
    });
    const { container } = renderWithToast(<VolunteerPage />);
    fireEvent.click(await screen.findByRole("button", { name: "활동 등록" }));
    await screen.findByRole("option", { name: /공원 정리 문제/ });
    fireEvent.change(screen.getByLabelText(/관련 생활 의견 연결/), { target: { value: "42" } });
    fireEvent.change(screen.getByPlaceholderText("활동 제목을 입력해 주세요."), { target: { value: "공원 정리 활동" } });
    fireEvent.change(screen.getByPlaceholderText("예: 기흥 호수공원"), { target: { value: "공원" } });
    fireEvent.change(screen.getByLabelText("참여자 모집 정원 (주최자 제외)"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("1인 예상 활동 시간 (분)"), { target: { value: "60" } });
    fireEvent.change(container.querySelectorAll('input[type="date"]')[0], { target: { value: "2026-11-02" } });
    fireEvent.change(container.querySelectorAll('input[type="date"]')[1], { target: { value: "2026-11-03" } });
    fireEvent.change(screen.getByPlaceholderText("활동 일시, 준비물 등 상세 내용을 적어주세요."), { target: { value: "주변 정리" } });
    fireEvent.click(screen.getByRole("button", { name: "공식 활동 등록" }));
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/volunteers") && init?.method === "POST");
      expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ issue_id: 42, activity_type: "OFFICIAL", expected_minutes: 60 });
    });
  });

  it("오래된 생활 의견을 페이지·검색으로 찾고 선택을 유지한다", async () => {
    setUserToken();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/comment-page?")) return Promise.resolve(jsonResponse({items:[],total:0,total_pages:1,current_page:1,page_size:6}));
      if (url.endsWith("/users/me")) return jsonResponse({ id: 7, is_admin: true });
      if (url.endsWith("/regions")) return jsonResponse([]);
      if (url.includes("/posts?")) {
        const second = new URL(url).searchParams.get("page") === "2";
        return jsonResponse({ items: [{ id: second ? 2 : 1, title: second ? "오래된 문제" : "최근 문제", post_type: "ISSUE" }], total_pages: 2 });
      }
      return jsonResponse({ items: [], total_pages: 1 });
    });
    renderWithToast(<VolunteerPage />);
    fireEvent.click(await screen.findByRole("button", { name: "활동 등록" }));
    await screen.findByRole("option", { name: /최근 문제/ });
    fireEvent.click(screen.getByRole("button", { name: "다음 의견" }));
    await screen.findByRole("option", { name: /오래된 문제/ });
    fireEvent.change(screen.getByLabelText(/관련 생활 의견 연결/), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("생활 의견 검색"), { target: { value: "공원" } });
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("search=%EA%B3%B5%EC%9B%90"))).toBe(true));
    expect(screen.getByLabelText(/관련 생활 의견 연결/)).toHaveValue("2");
  });

  it("활동 목록의 공식 활동 필터로 조건을 바꿔 조회한다", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/comment-page?")) return Promise.resolve(jsonResponse({items:[],total:0,total_pages:1,current_page:1,page_size:6}));
      if (url.endsWith("/regions")) return Promise.resolve(jsonResponse([]));
      if (url.startsWith("http") && url.includes("/posts?post_type=ISSUE")) {
        return Promise.resolve(jsonResponse({ items: [] }));
      }
      return Promise.resolve(jsonResponse({
        items: [{
          id: 13, title: "공원 정화 활동", location: "기흥 호수공원",
          capacity: 5, activity_type: "OFFICIAL", reward_point: 30,
          status: "OPEN", start_date: "2026-10-20", end_date: "2026-10-20",
          created_at: "2026-10-13", app_count: 1,
        }],
        total_pages: 1,
      }));
    });
    renderWithToast(<VolunteerPage />);

    expect(await screen.findByText("공원 정화 활동")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /공식 활동/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("activity_type=OFFICIAL"), expect.objectContaining({ signal: expect.anything() }),
      ),
    );
  });

  it("주민은 모집 일정과 내용을 입력해 활동을 등록한다", async () => {
    setUserToken();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/comment-page?")) return Promise.resolve(jsonResponse({items:[],total:0,total_pages:1,current_page:1,page_size:6}));
      if (url.endsWith("/regions")) return Promise.resolve(jsonResponse([]));
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({ is_admin: false }));
      }
      if (url.includes("/posts?post_type=ISSUE")) return Promise.resolve(jsonResponse({ items: [] }));
      if (url.endsWith("/volunteers") && init?.method === "POST") {
        return Promise.resolve(jsonResponse({ id: 20 }));
      }
      return Promise.resolve(jsonResponse({ items: [], total_pages: 1 }));
    });
    const { container } = renderWithToast(<VolunteerPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "활동 등록" }),
    );
    fireEvent.change(screen.getByPlaceholderText("같이 할 활동의 제목을 적어주세요."), {
      target: { value: "공원 정화 모임" },
    });
    fireEvent.change(screen.getByPlaceholderText("예: 기흥 호수공원"), {
      target: { value: "기흥 호수공원" },
    });
    fireEvent.change(screen.getByLabelText("참여자 모집 정원 (주최자 제외)"), {
      target: { value: "6" },
    });
    fireEvent.change(container.querySelectorAll('input[type="date"]')[0], {
      target: { value: "2026-10-20" },
    });
    fireEvent.change(container.querySelectorAll('input[type="date"]')[1], {
      target: { value: "2026-10-21" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("활동 일시, 준비물 등 상세 내용을 적어주세요."),
      { target: { value: "이웃과 함께 공원을 정리합니다." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "주민 활동 등록" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/volunteers$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const createCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith("/volunteers") && init?.method === "POST",
    );
    expect(JSON.parse(String(createCall?.[1]?.body))).toMatchObject({
      title: "공원 정화 모임",
      activity_type: "COMMUNITY",
      expected_minutes: 60,
    });
  });

  it("비로그인 사용자는 활동 상세에서 로그인 화면으로 이동한다", () => {
    const router = configureNavigation("/", "id=13");
    renderWithToast(<VolunteerDetailPage />);

    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("로그인한 사용자는 활동을 확인하고 참여 신청을 전송한다", async () => {
    setUserToken();
    const router = configureNavigation("/", "id=13");
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/comment-page?")) return Promise.resolve(jsonResponse({items:[],total:0,total_pages:1,current_page:1,page_size:6}));
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({ is_admin: false }));
      }
      if (url.endsWith("/volunteers/13/status")) {
        return Promise.resolve(jsonResponse({ app_count: 2, is_applied: false }));
      }
      if (url.endsWith("/volunteers/13") && init?.method !== "POST") {
        return Promise.resolve(jsonResponse({
          id: 13,
          title: "공원 정화 활동",
          content: "이웃과 함께 공원을 정리해요.",
          location: "기흥 호수공원",
          capacity: 5,
          activity_type: "COMMUNITY",
          reward_point: 0,
          status: "OPEN",
          start_date: new Date(Date.now() - 86400000).toISOString().replace(/Z$/, ""),
          end_date: new Date(Date.now() + 86400000).toISOString().replace(/Z$/, ""),
          user_id: 9,
          created_at: "2026-10-13T00:00:00",
          author_nickname: "산책주최자",
          author_profile_image_url: "/uploads/profile_" + "b".repeat(32) + ".jpg",
          email: "host-private@example.test",
        }));
      }
      return Promise.resolve(jsonResponse({}));
    });
    renderWithToast(<VolunteerDetailPage />);

    expect(await screen.findByRole("heading", { name: "공원 정화 활동" })).toBeInTheDocument();
    expect(screen.getByRole('group',{name:'주최자'})).toHaveTextContent('산책주최자');
    expect(screen.getByRole('img',{name:'프로필 사진'})).toHaveAttribute('src',expect.stringContaining('/uploads/profile_'));
    expect(screen.queryByText('host-private@example.test')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url])=>/\/users\/\d+(?:\/|$)/.test(String(url)))).toBe(false);
    expect(screen.getByText("기흥 호수공원")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /참여 신청하기/ }));
    fireEvent.click(await screen.findByRole("button", { name: "확인" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/volunteers\/13\/apply$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(router.push).not.toHaveBeenCalled();
  });
});
