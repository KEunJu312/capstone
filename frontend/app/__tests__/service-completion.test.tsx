import { act, render, screen, waitFor } from "@testing-library/react";
import LocalNews from "../components/LocalNews";
import AdminLayout from "../admin/layout";
import { accountRequest } from "../lib/api";
import { configureNavigation } from "../testUtils";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
jest.mock("next/navigation", () => ({ usePathname: jest.fn(), useRouter: jest.fn(), useSearchParams: jest.fn() }));
const request = jest.mocked(accountRequest);
const articles = [{id:1,title:"동네 전시 안내",link:"https://example.test/news",region:"용인시",reaction:null,description:"짧은 설명",source:"example.test",published_at:"2026-11-03T00:00:00Z",like_count:0,comment_count:0}];
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); configureNavigation(); });

it("홈은 용인시 뉴스와 집계만 보여주고 뉴스 탭으로 연결한다", async () => {
  request.mockResolvedValue(articles);
  render(<LocalNews />);
  expect(await screen.findByRole("link", {name:/동네 전시 안내/})).toHaveAttribute("href", "/posts?tab=NEWS&article=1");
  expect(screen.getByRole("link", {name:"더 보기 →"})).toHaveAttribute("href", "/posts?tab=NEWS");
  expect(screen.queryByRole("button", {name:"관심 있어요"})).not.toBeInTheDocument();
  expect(screen.queryByText("내 관심 분야와 통계 참여 설정")).not.toBeInTheDocument();
  expect(screen.getByRole("img", {name:"댓글 0개, 좋아요 0개"})).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
});

it("이전 로그인 계정의 늦은 뉴스 응답을 표시하지 않는다", async () => {
  localStorage.setItem("token","old");
  let finish!: (data: unknown) => void;
  request.mockImplementation(async path => path === "/news" && localStorage.getItem("token") === "old" ? new Promise(resolve => {finish=resolve;}) : []);
  render(<LocalNews />);
  await waitFor(() => expect(finish).toBeDefined());
  act(() => { localStorage.clear(); window.dispatchEvent(new Event("auth-changed")); });
  await act(async () => { finish(articles); });
  expect(screen.queryByText("동네 전시 안내")).not.toBeInTheDocument();
});

it("권한이 없는 관리 페이지는 자식 내용을 렌더링하지 않는다", async () => {
  localStorage.setItem("token", "authenticated-session");
  configureNavigation("/admin/missions"); request.mockResolvedValue({role:"ANALYST", permissions:["analytics.read"]});
  render(<AdminLayout><p>보호된 심사 화면</p></AdminLayout>);
  expect(await screen.findByRole("alert")).toHaveTextContent("권한이 없습니다");
  expect(screen.queryByText("보호된 심사 화면")).not.toBeInTheDocument();
});

it("활동 운영 역할은 관리자 플래그 없이 미션 화면에 접근한다", async () => {
  localStorage.setItem("token", "authenticated-session");
  configureNavigation("/admin/missions"); request.mockResolvedValue({is_admin:false,role:"COORDINATOR",permissions:["missions.manage"]});
  render(<AdminLayout><p>활동 심사</p></AdminLayout>);
  expect(await screen.findByText("활동 심사")).toBeInTheDocument();
});
