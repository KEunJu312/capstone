import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import HomePage from "../page";
import ShopPage from "../shop/page";
import MyPage from "../mypage/page";
import { configureNavigation, emptyHomeResponses, jsonResponse, renderWithToast, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn()}));
jest.mock("../components/HomeMissionWidget", () => ({__esModule: true, default: () => null}));
jest.mock("../components/LocalNews", () => ({__esModule: true, default: () => <p>정상 뉴스</p>}));
jest.mock("../components/CommunityDragon", () => ({__esModule: true, default: () => null}));
const product = {id: 1, name: "정상 쿠폰", description: "교환 상품", price: 100, category: "COUPON"};
const coupon = {id: 1, name: "보유 쿠폰", description: "사용 가능", price: 100, remaining_balance: 100, is_used: false, created_at: "2026-11-04T01:00:00Z"};
beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); configureNavigation(); window.history.replaceState({}, "", "/"); });
afterEach(() => jest.restoreAllMocks());

it.each(["http", "network", "timeout", "invalid"])("상점 %s 실패·반복 실패·복구를 빈 상품과 구분한다", async failure => {
  let recovered = false;
  jest.spyOn(globalThis, "fetch").mockImplementation(async () => {
    if (recovered) return jsonResponse([product]);
    if (failure === "network") throw new TypeError("Failed to fetch");
    if (failure === "timeout") throw new DOMException("Timeout", "TimeoutError");
    return failure === "invalid" ? jsonResponse({items: []}) : jsonResponse({}, 503);
  });
  renderWithToast(<ShopPage />);
  await screen.findByRole("alert");
  expect(screen.queryByText(/등록된 쿠폰이 없습니다/)).not.toBeInTheDocument();
  expect(screen.queryByText(/등록된 특산물이 없습니다/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
  await waitFor(() => expect(screen.getByRole("button", {name: "다시 불러오기"})).not.toBeDisabled());
  expect(screen.getByRole("alert")).toHaveTextContent("상품 목록을 불러오지 못했습니다.");
  recovered = true;
  fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
  expect(await screen.findByText(product.name)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("상점은 지연 중 빈 결과를 숨기고 정상 빈 응답 후에만 표시한다", async () => {
  let finish!: (value: Response) => void;
  jest.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(resolve => {finish = resolve;}));
  renderWithToast(<ShopPage />);
  expect(screen.getByRole("status")).toHaveTextContent("상품을 불러오는 중");
  expect(screen.queryByText(/등록된 쿠폰이 없습니다/)).not.toBeInTheDocument();
  await act(async () => finish(jsonResponse([])));
  expect(screen.getByText("등록된 쿠폰이 없습니다.")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it.each(["/posts", "/volunteers", "/posts/hot"])("홈 %s 실패는 해당 카드에만 표시하고 재시도로 복구한다", async endpoint => {
  let failed = true;
  const spy = jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
    if (String(input).endsWith(endpoint) && failed) return jsonResponse({}, 503);
    return emptyHomeResponses(input);
  });
  renderWithToast(<HomePage />);
  await screen.findAllByRole("alert");
  expect(screen.getByText("정상 뉴스")).toBeInTheDocument();
  const title = endpoint === "/posts" ? "새로운 동네 소식" : endpoint === "/posts/hot" ? "지금 관심받는 이야기" : "지역 참여";
  const card = screen.getByRole("heading", {name: title}).closest("section")!;
  expect(within(card).queryByText(/없습니다/)).not.toBeInTheDocument();
  fireEvent.click(within(card).getByRole("button", {name: "다시 불러오기"}));
  await waitFor(() => expect(within(card).getByRole("alert")).toBeInTheDocument());
  failed = false;
  fireEvent.click(within(card).getByRole("button", {name: "다시 불러오기"}));
  await waitFor(() => expect(within(card).queryByRole("alert")).not.toBeInTheDocument());
  expect(await within(card).findByText(/없습니다/)).toBeInTheDocument();
  expect(spy.mock.calls.filter(([url]) => String(url).endsWith(endpoint))).toHaveLength(3);
});

it("홈의 지연 응답은 로딩으로 표시하며 정상 데이터만 카드에 넣는다", async () => {
  let finish!: (value: Response) => void;
  jest.spyOn(globalThis, "fetch").mockImplementation(input => String(input).endsWith("/posts")
    ? new Promise(resolve => {finish = resolve;}) : Promise.resolve(emptyHomeResponses(input)));
  renderWithToast(<HomePage />);
  await waitFor(() => expect(finish).toBeDefined());
  const card = screen.getByRole("heading", {name: "새로운 동네 소식"}).closest("section")!;
  expect(within(card).getByRole("status")).toHaveTextContent("불러오는 중");
  expect(within(card).queryByText(/없습니다/)).not.toBeInTheDocument();
  await act(async () => finish(jsonResponse({items: [{id: 1, title: "이웃 이야기", content: "본문", post_type: "GENERAL", created_at: "2026-11-04T00:00:00Z"}]})));
  expect(within(card).getByText("이웃 이야기")).toBeInTheDocument();
});

it.each(["http", "network", "invalid"])("내 쿠폰 %s 오류는 빈 결과·0개를 숨기고 재시도한다", async failure => {
  setUserToken(); window.history.replaceState({}, "", "/mypage?tab=COUPONS");
  let recovered = false;
  jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/users/me")) return jsonResponse({id: 7, nickname: "주민", email: "test@example.test", total_point: 500, is_admin: false});
    if (url.endsWith("/shop/my-coupons")) {
      if (recovered) return jsonResponse([coupon]);
      if (failure === "network") throw new TypeError("Failed to fetch");
      return failure === "invalid" ? jsonResponse({items: []}) : jsonResponse({}, 503);
    }
    return jsonResponse([]);
  });
  renderWithToast(<MyPage />);
  await screen.findByText(/쿠폰 내역을 불러오지 못했습니다/);
  expect(screen.queryByText(/교환한 쿠폰이 없습니다/)).not.toBeInTheDocument();
  expect(screen.queryByText("0개 사용 가능")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
  await waitFor(() => expect(screen.getByRole("button", {name: "다시 불러오기"})).not.toBeDisabled());
  expect(screen.queryByText(/교환한 쿠폰이 없습니다/)).not.toBeInTheDocument();
  recovered = true;
  fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
  expect(await screen.findByText(coupon.name)).toBeInTheDocument();
  expect(screen.getByText("1개 사용 가능")).toBeInTheDocument();
  expect(screen.queryByText(/쿠폰 내역을 불러오지 못했습니다/)).not.toBeInTheDocument();
});
