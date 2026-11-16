import { DragonProvider } from "../components/DragonProvider";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import HomePage from "../page";
import Navbar from "../components/Navbar";
import NotificationsPage from "../notifications/page";
import axios from "axios";
import {
  configureNavigation,
  emptyHomeResponses,
  jsonResponse,
  renderWithToast,
  setUserToken,
} from "../testUtils";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

describe("홈, 알림, 내비게이션", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    configureNavigation();
    jest.spyOn(axios, "get").mockResolvedValue({ data: { mission: null, verification: null } });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("쪽지 배지는 편지 아이콘에만 표시하고 읽으면 해제하며 일반 알림은 유지한다", async () => {
    setUserToken(); configureNavigation("/posts");
    let messageRead = false;
    jest.spyOn(globalThis, "fetch").mockImplementation(input => Promise.resolve(jsonResponse(
      String(input).endsWith("/users/me") ? {is_admin:false} : [
        {id:1,message:"쪽지 도착",link:"/messages?message=9",is_read:messageRead,created_at:"2026-11-03"},
        {id:2,message:"댓글 도착",link:"/posts/1",is_read:false,created_at:"2026-11-03"},
      ]
    )));
    const view = renderWithToast(<Navbar />);
    const mailbox = await screen.findByRole("link", {name:"쪽지함"});
    expect(await within(mailbox).findByLabelText("안 읽은 쪽지 1개")).toBeInTheDocument();
    const bell = screen.getByRole("button", {name:"알림"});
    expect(within(bell).getByText("1")).toBeInTheDocument();
    fireEvent.click(bell);
    expect(await screen.findByText("댓글 도착")).toBeInTheDocument();
    expect(screen.queryByText("쪽지 도착")).not.toBeInTheDocument();
    await act(async () => { messageRead = true; window.dispatchEvent(new Event("notifications-changed")); });
    await waitFor(() => expect(within(mailbox).queryByLabelText(/안 읽은 쪽지/)).not.toBeInTheDocument());
    expect(within(bell).getByText("1")).toBeInTheDocument();
    view.unmount(); renderWithToast(<NotificationsPage />);
    expect(await screen.findByText("댓글 도착")).toBeInTheDocument();
    expect(screen.queryByText("쪽지 도착")).not.toBeInTheDocument();
  });

  it("쪽지함 링크를 표시하고 늦은 알림 응답이 쪽지 읽음 처리를 되돌리지 않는다", async () => {
    setUserToken(); configureNavigation("/posts");
    let old!: (value: Response) => void;
    let calls = 0;
    jest.spyOn(globalThis, "fetch").mockImplementation(input => {
      if (String(input).endsWith("/users/me")) return Promise.resolve(jsonResponse({is_admin:false}));
      if (++calls === 1) return new Promise(resolve => { old = resolve; });
      return Promise.resolve(jsonResponse([{id:1,message:"쪽지 도착",is_read:true,created_at:"2026-11-03"}]));
    });
    renderWithToast(<Navbar />);
    expect(await screen.findByRole("link",{name:"쪽지함"})).toHaveAttribute("href","/messages");
    await waitFor(()=>expect(old).toBeDefined());
    act(()=>window.dispatchEvent(new Event("notifications-changed")));
    await waitFor(()=>expect(calls).toBe(2));
    await act(async()=>old(jsonResponse([{id:1,message:"쪽지 도착",is_read:false,created_at:"2026-11-03"}])));
    expect(screen.getByRole("button",{name:"알림"})).not.toHaveTextContent("1");
  });

  it.each([200, 401])("이전 계정의 늦은 알림 응답 %s가 새 로그인과 알림을 덮어쓰지 않는다", async status => {
    configureNavigation('/posts');
    localStorage.setItem("token", "old-session");
    let resolveOld!: (response: Response) => void;
    jest.spyOn(globalThis,"fetch").mockImplementation((input,options) => {
      // The fixture chooses the current simulated session; credentials are now HttpOnly cookies.
      expect(options).toEqual(expect.objectContaining({ credentials: 'include', headers: {'x-browser-session':'1'} }));
      const token=localStorage.getItem('token');
      if (String(input).endsWith('/users/me')) return Promise.resolve(jsonResponse({is_admin:token==='new-session'}));
      if (token==='old-session') return new Promise(done=>{resolveOld=done;});
      return Promise.resolve(jsonResponse([{id:2,message:'새 계정 알림',is_read:false,created_at:'2026-10-29'},
        {id:3,message:'두 번째 새 알림',is_read:false,created_at:'2026-10-29'}]));
    });
    renderWithToast(<Navbar />);
    await waitFor(()=>expect(resolveOld).toBeDefined());
    act(()=>{localStorage.setItem('token','new-session');window.dispatchEvent(new Event('auth-changed'));});
    expect(await screen.findByRole('link',{name:'관리자'})).toBeInTheDocument();
    await act(async()=>{resolveOld(jsonResponse([{id:1,message:'이전 계정 알림',is_read:false}],status));});
    expect(localStorage.getItem('token')).toBe('new-session');
    expect(screen.getByRole('link',{name:'관리자'})).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'알림'})).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button',{name:/알림/}));
    expect(await screen.findByText('새 계정 알림')).toBeInTheDocument();
    expect(screen.queryByText('이전 계정 알림')).not.toBeInTheDocument();
  });

  it("홈에서 주요 기능으로 가는 빠른 이동 메뉴를 제공한다", async () => {
    jest.spyOn(globalThis, "fetch").mockImplementation((input) =>
      Promise.resolve(
        String(input).includes("/community/dragon-status")
          ? jsonResponse({ current_dragon_point: 1200 })
          : emptyHomeResponses(input),
      ),
    );
    renderWithToast(<DragonProvider><HomePage /></DragonProvider>);

    expect(await screen.findByText("지금 관심받는 이야기")).toBeInTheDocument();
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith(
      `${process.env.NEXT_PUBLIC_API_URL}/news`, expect.objectContaining({ signal: expect.anything() }),
    ));
    expect(screen.getByRole("link", { name: "데일리 미션" })).toHaveAttribute(
      "href",
      "/missions",
    );
    expect(screen.getByRole("link", { name: "동네 소식" })).toHaveAttribute(
      "href",
      "/posts",
    );
    expect(screen.getByRole("link", { name: "지역 참여" })).toHaveAttribute(
      "href",
      "/volunteers",
    );
    expect(screen.getByRole("link", { name: /포인트 상점/ })).toHaveAttribute(
      "href",
      "/shop",
    );
  });

  it("로그인한 홈은 회원 지역 데이터만 한 번 불러온다", async () => {
    setUserToken();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/users/me")) return Promise.resolve(jsonResponse({id:1, region_id:1}));
      if (url.endsWith("/regions")) {
        return Promise.resolve(jsonResponse([{ id: 1, name: "기흥구" }]));
      }
      if (url.includes("/community/dragon-status")) {
        return Promise.resolve(jsonResponse({ current_dragon_point: 1200 }));
      }
      return Promise.resolve(emptyHomeResponses(input));
    });

    renderWithToast(<DragonProvider><HomePage /></DragonProvider>);

    expect(await screen.findByText("기흥구")).toBeInTheDocument();
    await waitFor(() => {
      const requestedUrls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(requestedUrls.filter((url) => url.includes("/posts?region_id=1"))).toHaveLength(1);
      expect(requestedUrls.filter((url) => url.includes("/volunteers?region_id=1"))).toHaveLength(1);
    });
  });

  it("비로그인 내비게이션은 주요 페이지와 회원가입 링크를 제공한다", () => {
    configureNavigation("/posts");
    renderWithToast(<Navbar />);

    expect(screen.getByRole("link", { name: "동네 소식" })).toHaveAttribute("href", "/posts");
    expect(screen.getByRole("link", { name: "지역 참여" })).toHaveAttribute("href", "/volunteers");
    expect(screen.getByRole("link", { name: "데일리 미션" })).toHaveAttribute("href", "/missions");
    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
  });

  it.each([
    {is_admin:true,permissions:[],href:'/admin'},
    {is_admin:false,permissions:['analytics.read'],href:'/admin'},
  ])("최고 관리자 $is_admin 계정의 관리자 메뉴 $href와 알림·계정 아이콘을 확인한다", async account => {
    setUserToken();
    configureNavigation("/posts");
    jest.spyOn(globalThis, "confirm").mockReturnValue(true);
    jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).endsWith("/users/me")) {
        return Promise.resolve(jsonResponse(account));
      }
      return Promise.resolve(jsonResponse([
        { id: 1, message: "새 댓글이 등록되었습니다.", link: "/posts/1", is_read: false },
        { id: 2, message: "알림을 확인했습니다.", link: "/posts/2", is_read: true },
      ]));
    });
    renderWithToast(<Navbar />);

    expect(await screen.findByRole("link", { name: /관리자/ })).toHaveAttribute("href", account.href);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "내 계정" })).toHaveAttribute("href", "/mypage");
    expect(screen.getByRole("button", { name: "알림" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "로그아웃" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "마이페이지" })).not.toBeInTheDocument();
  });

  it("홈에서는 메뉴 대신 통합 검색창을 제공한다", () => {
    renderWithToast(<Navbar />);
    expect(screen.queryByRole("navigation", { name: "주요 메뉴" })).not.toBeInTheDocument();
    expect(screen.getByRole("search")).toHaveAttribute("action", "/search");
    expect(screen.getByRole("searchbox", { name: "통합 검색" })).toHaveAttribute("name", "q");
  });

  it("읽지 않은 알림을 누르면 읽음 처리 후 게시글 주소를 보정해 이동한다", async () => {
    setUserToken();
    const router = configureNavigation();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/posts/my/notifications/21/read") && init?.method === "PATCH") {
        return Promise.resolve(jsonResponse({}));
      }
      return Promise.resolve(jsonResponse([
        {
          id: 21,
          message: "내 게시글에 새로운 댓글이 달렸습니다.",
          link: "/posts/21",
          is_read: false,
          created_at: "2026-10-13T00:00:00",
        },
      ]));
    });
    renderWithToast(<NotificationsPage />);

    fireEvent.click(await screen.findByText("내 게시글에 새로운 댓글이 달렸습니다."));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/notifications\/21\/read$/),
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/posts/detail?id=21"));
  });

  it("로그인하지 않은 상태에서 알림 페이지에 접근하면 로그인 화면으로 보낸다", async () => {
    const router = configureNavigation();
    renderWithToast(<NotificationsPage />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(await screen.findByText("로그인이 필요합니다.")).toBeInTheDocument();
  });
});
