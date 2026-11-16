jest.mock("../components/AdminOperations", () => ({ __esModule: true, default: () => null }));
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import MyPage from "../mypage/page";
import ShopPage from "../shop/page";
import AdminDashboardPage from "../admin/page";
import AdminMissionPage from "../admin/missions/page";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn()}));
const failures = ["http", "network", "timeout", "invalid"] as const;
const user = {id: 7, nickname: "주민", email: "test@example.test", total_point: 100, is_admin: true};
beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); configureNavigation(); setUserToken(); window.history.replaceState({}, "", "/"); });
afterEach(() => jest.restoreAllMocks());

const tabs = [
  ["/users/me/points", "포인트 내역", "포인트", "아직 적립/사용된 포인트가 없습니다."],
  ["/users/me/posts", "내가 쓴 게시물", "게시물", "작성한 글이 없습니다."],
  ["/users/me/comments", "내가 쓴 댓글", "댓글", "작성한 댓글이 없습니다."],
  ["/users/me/followed-issues", "스크랩한 게시물", "스크랩", "아직 스크랩한 게시물이 없습니다."],
  ["/users/me/applications", "나의 봉사", "신청 활동", "신청한 활동이 없습니다."],
  ["/users/me/hosted-volunteers", "나의 봉사", "주최 활동", "주최 중인 활동이 없습니다."],
] as const;

describe.each(failures)("마이페이지 %s", failure => {
  it.each(tabs)("%s 실패·반복 실패·복구를 구분한다", async (endpoint, menu, label, empty) => {
    let recovered = false;
    jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/users/me")) return jsonResponse(user);
      if (!recovered && url.endsWith(endpoint)) {
        if (failure === "network") throw new TypeError("Failed to fetch");
        if (failure === "timeout") throw new DOMException("Timed out", "TimeoutError");
        return jsonResponse(failure === "invalid" ? {} : {detail: "unavailable"}, failure === "invalid" ? 200 : 503);
      }
      return jsonResponse([]);
    });
    renderWithToast(<MyPage />);
    fireEvent.click(await screen.findByRole("button", {name: new RegExp(menu)}));
    await screen.findByText(new RegExp(label + " 내역을 불러오지 못했습니다"));
    expect(screen.queryByText(empty)).not.toBeInTheDocument();
    const menuButton = screen.getByRole("button", {name: new RegExp(menu)});
    expect(menuButton).not.toHaveTextContent(/0개|0건/);
    fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
    await waitFor(() => expect(screen.getByRole("button", {name: "다시 불러오기"})).not.toBeDisabled());
    expect(screen.queryByText(empty)).not.toBeInTheDocument();
    recovered = true;
    fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
    expect(await screen.findByText(empty)).toBeInTheDocument();
    expect(screen.queryByRole("button", {name: "다시 불러오기"})).not.toBeInTheDocument();
  });
});

describe.each(failures)("관리자 목록 %s", failure => {
  it.each(["/missions/admin/list", "/missions/verifications"])("%s 오류와 건수를 숨김 없이 안내하고 복구한다", async endpoint => {
    let recovered = false;
    jest.spyOn(axios, "get").mockImplementation(async url => {
      if (!recovered && url.endsWith(endpoint)) {
        if (failure === "invalid") return {data: {invalid: true}};
        throw {isAxiosError: true, code: failure === "timeout" ? "ECONNABORTED" : undefined, response: failure === "http" ? {status: 503} : undefined};
      }
      return {data: []};
    });
    renderWithToast(<AdminMissionPage />);
    const mission = endpoint.endsWith("/list");
    if (mission) fireEvent.click(screen.getByRole("button", {name: "미션 등록 및 내역"}));
    const empty = mission ? "등록된 데일리 미션이 없습니다." : "현재 대기 중인 인증 사진이 없습니다.";
    await screen.findByRole("alert");
    expect(screen.queryByText(empty)).not.toBeInTheDocument();
    if (!mission) expect(screen.getByRole("button", {name: /사진 심사 대기열/})).not.toHaveTextContent("0");
    fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
    await screen.findByRole("alert");
    recovered = true;
    fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
    expect(await screen.findByText(empty)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["/posts/admin/stats", "/posts/admin/reports"])("%s 오류에서 빈 통계를 보여주지 않고 복구한다", async endpoint => {
    let recovered = false;
    const router = configureNavigation();
    jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/users/me")) return jsonResponse(user);
      if (!recovered && url.endsWith(endpoint)) {
        if (failure === "network") throw new TypeError("Failed to fetch");
        if (failure === "timeout") throw new DOMException("Timed out", "TimeoutError");
        return jsonResponse({}, failure === "http" ? 503 : 200);
      }
      return jsonResponse(url.endsWith("/stats") ? {stats: {total_posts: 9}, recent_issues: []} : []);
    });
    renderWithToast(<AdminDashboardPage />);
    await screen.findByRole("alert");
    expect(screen.queryByText("등록된 의견이 없습니다.")).not.toBeInTheDocument();
    expect(screen.queryByText("0건 대기 중")).not.toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
    await screen.findByRole("alert");
    recovered = true;
    fireEvent.click(screen.getByRole("button", {name: "다시 불러오기"}));
    expect(await screen.findByText("9")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

it.each([401, 403])("관리자 대시보드 %i는 내용 없이 접근을 거절한다", async status => {
  const router = configureNavigation();
  jest.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({}, status));
  renderWithToast(<AdminDashboardPage />);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(status === 401 ? "/login" : "/"));
  expect(screen.queryByText("관리자 통합 대시보드")).not.toBeInTheDocument();
});

describe.each(["POST", "PUT"])("상품 %s", method => {
  it.each([422, 403, 500, "network", "timeout"])("%s 오류에서 입력을 보존하고 성공 시 닫는다", async failure => {
    let recovered = false;
    const product = {id: 1, name: "기존 상품", description: "설명", price: 100, category: "COUPON"};
    jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (init?.method === method) {
        if (!recovered) {
          if (typeof failure === "string") throw new TypeError(failure);
          return jsonResponse({detail: [{type: "greater_than_equal", loc: ["body", "price"]}]}, failure);
        }
        return jsonResponse({id: 1});
      }
      return jsonResponse(String(input).endsWith("/users/me") ? user : [product]);
    });
    renderWithToast(<ShopPage />);
    fireEvent.click(await screen.findByRole("button", {name: method === "PUT" ? "수정" : /상품 수동 등록/}));
    const input = (label: string) => screen.getByText(label).parentElement!.querySelector("input")!;
    fireEvent.change(input("상품명"), {target: {value: "저장할 상품"}});
    fireEvent.change(input("가격 (P)"), {target: {value: "100"}});
    fireEvent.change(input("상품 설명"), {target: {value: "유지할 설명"}});
    fireEvent.click(screen.getByRole("button", {name: method === "PUT" ? "수정 완료" : "상품 등록하기"}));
    await screen.findByRole("alert");
    expect(input("상품명")).toHaveValue("저장할 상품");
    expect(input("상품 설명")).toHaveValue("유지할 설명");
    recovered = true;
    fireEvent.click(screen.getByRole("button", {name: method === "PUT" ? "수정 완료" : "상품 등록하기"}));
    await screen.findByText(method === "PUT" ? "상품 수정이 완료되었습니다." : "상품 등록이 완료되었습니다.");
    expect(screen.queryByText("상품명")).not.toBeInTheDocument();
  });
});

it("상품 저장 지연 중 중복 제출과 폼 닫기를 막는다", async () => {
  let finish!: (response: Response) => void;
  const spy = jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (init?.method === "POST") return new Promise(resolve => {finish = resolve;});
    return jsonResponse(String(input).endsWith("/users/me") ? user : []);
  });
  renderWithToast(<ShopPage />);
  fireEvent.click(await screen.findByRole("button", {name: /상품 수동 등록/}));
  const form = screen.getByRole("button", {name: "상품 등록하기"}).closest("form")!;
  fireEvent.submit(form); fireEvent.submit(form);
  expect(spy.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  expect(screen.getByRole("button", {name: /상품 수동 등록/})).toBeDisabled();
  expect(screen.getByRole("spinbutton")).toBeDisabled();
  await act(async () => finish(jsonResponse({id: 1})));
  expect(within(document.body).queryByText("상품명")).not.toBeInTheDocument();
});
