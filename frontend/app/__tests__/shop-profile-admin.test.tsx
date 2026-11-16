jest.mock("../components/AdminOperations", () => ({ __esModule: true, default: () => null }));
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import AdminDashboardPage from "../admin/page";
import MyPage from "../mypage/page";
import ShopPage from "../shop/page";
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

describe("상점, 마이페이지, 관리자 대시보드", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    configureNavigation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("상점은 상품을 표시하고 검색어로 상품을 좁힌다", async () => {
    jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).endsWith("/shop/products")) {
        return Promise.resolve(jsonResponse([
          { id: 1, name: "기흥 카페 쿠폰", description: "커피 한 잔", price: 20, category: "COUPON" },
          { id: 2, name: "용인 배", description: "지역 특산물", price: 30, category: "LOCAL" },
        ]));
      }
      return Promise.resolve(jsonResponse({}));
    });
    renderWithToast(<ShopPage />);

    expect(await screen.findByText("기흥 카페 쿠폰")).toBeInTheDocument();
    expect(screen.getByText("용인 배")).toBeInTheDocument();
    fireEvent.change(
      screen.getByPlaceholderText("교환하고 싶은 상품권이나 지역 특산물을 검색해 보세요!"),
      { target: { value: "카페" } },
    );
    expect(screen.getByText("기흥 카페 쿠폰")).toBeInTheDocument();
    expect(screen.queryByText("용인 배")).not.toBeInTheDocument();
  });

  it("로그인 사용자는 포인트 잔액으로 상품을 교환한다", async () => {
    setUserToken();
    const fetchMock =     jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/shop/products")) {
        return Promise.resolve(jsonResponse([
          { id: 6, name: "동네 카페 쿠폰", description: "음료 쿠폰", price: 40, category: "COUPON" },
        ]));
      }
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({ total_point: 120, is_admin: false }));
      }
      return Promise.resolve(jsonResponse({}));
    });
    renderWithToast(<ShopPage />);

    expect(await screen.findByText("120")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "교환" }));
    fireEvent.click(await screen.findByRole("button", { name: "확인" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/shop\/products\/6\/buy$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(await screen.findByText("교환되었습니다! 마이페이지 쿠폰함에서 확인하세요.")).toBeInTheDocument();
  });

  it("관리자는 상점에 수동 쿠폰을 등록한다", async () => {
    setUserToken();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/shop/products") && init?.method === "POST") {
        return Promise.resolve(jsonResponse({ id: 33 }));
      }
      if (url.endsWith("/shop/products")) return Promise.resolve(jsonResponse([]));
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({ total_point: 0, is_admin: true }));
      }
      return Promise.resolve(jsonResponse({}));
    });
    renderWithToast(<ShopPage />);

    fireEvent.click(await screen.findByRole("button", { name: /상품 수동 등록/ }));
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "MANUAL_COUPON" },
    });
    fireEvent.change(screen.getByText("상품명").parentElement!.querySelector("input")!, {
      target: { value: "수동 등록 카페 쿠폰" },
    });
    fireEvent.change(screen.getByText("가격 (P)").parentElement!.querySelector("input")!, {
      target: { value: "50" },
    });
    fireEvent.change(screen.getByText("상품 설명").parentElement!.querySelector("input")!, {
      target: { value: "동네 카페 음료 교환권" },
    });
    fireEvent.click(screen.getByRole("button", { name: "상품 등록하기" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/shop\/products$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const createCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith("/shop/products") && init?.method === "POST",
    );
    expect(JSON.parse(String(createCall?.[1]?.body))).toMatchObject({
      name: "수동 등록 카페 쿠폰",
      price: 50,
      category: "MANUAL_COUPON",
    });
  });

  it("로그인하지 않은 마이페이지 접근은 로그인 화면으로 이동한다", () => {
    const router = configureNavigation();
    renderWithToast(<MyPage />);

    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("마이페이지에서 프로필과 포인트 내역을 불러온다", async () => {
    setUserToken();
    jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({
          id: 7, email: "resident@example.com", nickname: "동네 이웃",
          total_point: 85, is_admin: false,
        }));
      }
      if (url.endsWith("/users/me/points")) {
        return Promise.resolve(jsonResponse([
          { id: 2, amount: 15, description: "미션 보상", created_at: "2026-10-13T00:00:00" },
        ]));
      }
      return Promise.resolve(jsonResponse([]));
    });
    renderWithToast(<MyPage />);

    expect(await screen.findByText("동네 이웃")).toBeInTheDocument();
    expect(screen.getByText("resident@example.com")).toBeInTheDocument();
    expect(screen.getByText("85 P")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /보유 포인트/ }));
    expect(await screen.findByText("미션 보상")).toBeInTheDocument();
  });

  it("닉네임 변경 직후 남은 기간을 31일이 아닌 최대 30일로 표시한다", async () => {
    setUserToken();
    const serverTimestampAhead = new Date(Date.now() + 5_000).toISOString();
    jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({
          id: 7,
          email: "resident@example.com",
          nickname: "동네 이웃",
          nickname_updated_at: serverTimestampAhead,
          total_point: 85,
          is_admin: false,
        }));
      }
      return Promise.resolve(jsonResponse([]));
    });
    renderWithToast(<MyPage />);

    fireEvent.click(await screen.findByRole("button", { name: /프로필 수정/ }));

    expect(await screen.findByText(/남은 기간: 약 30일/)).toBeInTheDocument();
    expect(screen.queryByText(/남은 기간: 약 31일/)).not.toBeInTheDocument();
  });

  it("마이페이지에서 로그아웃하면 토큰을 지우고 홈으로 이동한다", async () => {
    setUserToken();
    const router = configureNavigation("/mypage");
    jest.spyOn(globalThis, "fetch").mockImplementation(async input => jsonResponse(
      String(input).endsWith("/users/me")
        ? { id: 7, nickname: "동네 이웃", total_point: 0, is_admin: false }
        : [],
    ));
    renderWithToast(<MyPage />);

    fireEvent.click(await screen.findByRole("button", { name: "로그아웃" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "로그아웃" }));
    await waitFor(() => expect(localStorage.getItem("token")).toBeNull());

    expect(localStorage.getItem("token")).toBeNull();
    expect(router.replace).toHaveBeenCalledWith("/");
  });

  it("서버 로그아웃 실패 시 토큰을 지우거나 성공 안내를 하지 않는다", async () => {
    setUserToken();
    const router = configureNavigation("/mypage");
    jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
      if (String(input).endsWith("/auth/logout")) return jsonResponse({ message: "failed" }, 500);
      return jsonResponse(String(input).endsWith("/users/me") ? { id: 7, nickname: "주민", total_point: 0, is_admin: false } : []);
    });
    renderWithToast(<MyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "로그아웃" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "로그아웃" }));
    await screen.findByText("로그아웃을 완료하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.");
    expect(localStorage.getItem("token")).not.toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("관리자 대시보드는 통계와 신고 자료를 불러온다", async () => {
    setUserToken();
    const router = configureNavigation();
    jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/users/me")) return Promise.resolve(jsonResponse({is_admin:true}));
      if (url.endsWith("/posts/admin/reports")) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith("/posts/admin/stats")) {
        return Promise.resolve(jsonResponse({
          stats: { total_posts: 12, total_issues: 3, review: 1, participating: 1, resolved: 1 },
          recent_issues: [],
        }));
      }
      return Promise.resolve(jsonResponse({}));
    });
    renderWithToast(<AdminDashboardPage />);

    expect(await screen.findByRole("heading", { name: "관리자 통합 대시보드" })).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("관리자는 신고 접수를 반려 처리할 수 있다", async () => {
    setUserToken();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/users/me")) return Promise.resolve(jsonResponse({is_admin:true}));
      if (url.endsWith("/posts/admin/reports")) {
        if (init?.method === "PATCH") return Promise.resolve(jsonResponse({}));
        return Promise.resolve(jsonResponse([{
          report_id: 9,
          reason: "부적절한 게시글",
          created_at: "2026-10-13T00:00:00",
          status: "PENDING",
          admin_memo: null,
          post: { id: 12, title: "검토가 필요한 게시글", content: "내용" },
        }]));
      }
      if (url.endsWith("/posts/admin/stats")) {
        return Promise.resolve(jsonResponse({
          stats: { total_posts: 12, total_issues: 3, review: 1, participating: 1, resolved: 1 },
          recent_issues: [],
        }));
      }
      return Promise.resolve(jsonResponse({}));
    });
    renderWithToast(<AdminDashboardPage />);

    expect(await screen.findByText("검토가 필요한 게시글")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "내역 반려" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "확인" }));
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "신고 대상이 아닌 게시물입니다." } });
    fireEvent.click(screen.getByRole("button", { name: "확인" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/posts/admin/reports/9?action=REJECT"),
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("로그인하지 않은 관리 대시보드 접근을 로그인으로 보낸다", () => {
    const router = configureNavigation();
    renderWithToast(<AdminDashboardPage />);

    expect(router.replace).toHaveBeenCalledWith("/login");
  });
});
