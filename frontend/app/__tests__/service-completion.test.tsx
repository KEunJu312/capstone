import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LocalNews from "../components/LocalNews";
import CommunityReturn from "../components/CommunityReturn";
import AdminLayout from "../admin/layout";
import { accountRequest } from "../lib/api";
import { configureNavigation } from "../testUtils";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
jest.mock("next/navigation", () => ({ usePathname: jest.fn(), useRouter: jest.fn(), useSearchParams: jest.fn() }));
const request = jest.mocked(accountRequest);
const articles = [{id:1,title:"동네 전시 안내",link:"https://example.test/news",region:"기흥구",reaction:null}];
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); configureNavigation(); });

it("비로그인 뉴스는 반응을 요구하지 않고 로그인 안내를 제공한다", async () => {
  request.mockResolvedValue(articles);
  render(<LocalNews />);
  expect(await screen.findByRole("link", {name:"동네 전시 안내"})).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.queryByRole("button", {name:"관심 있어요"})).not.toBeInTheDocument();
  expect(screen.getByRole("link", {name:/로그인하면/})).toHaveAttribute("href", "/login");
  expect(request).toHaveBeenCalledWith("/news", expect.objectContaining({signal:expect.anything()}));
});

it("관심 반응을 저장·취소하고 통계는 별도 선택 동의로 저장한다", async () => {
  localStorage.setItem("token","session");
  request.mockImplementation(async (path, options) => {
    if (path === "/news") return articles;
    if (path === "/users/me/interests") return options?.body ? {...JSON.parse(String(options.body)),topics:{HOBBY:"취미·체험"}} : {interests:[],analytics_opt_in:false,topics:{HOBBY:"취미·체험"}};
    return {};
  });
  render(<LocalNews />);
  const less = await screen.findByRole("button", {name:"덜 보고 싶어요"});
  fireEvent.click(less);
  await waitFor(() => expect(less).toHaveAttribute("aria-pressed","true"));
  expect(screen.queryByRole("link",{name:"동네 전시 안내"})).not.toBeInTheDocument();
  fireEvent.click(less);
  expect(await screen.findByRole("link",{name:"동네 전시 안내"})).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("/news/1/reaction", expect.objectContaining({method:"DELETE"}));
  fireEvent.click(screen.getByText("내 관심 분야와 통계 참여 설정"));
  const consent = screen.getByLabelText(/지역별 관심 통계에/);
  expect(consent).not.toBeChecked();
  fireEvent.click(screen.getByLabelText("취미·체험"));
  fireEvent.click(screen.getByRole("button",{name:"관심 설정 저장"}));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/users/me/interests",expect.objectContaining({method:"PUT",body:JSON.stringify({interests:["HOBBY"],analytics_opt_in:false})})));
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
  configureNavigation("/admin/missions"); request.mockResolvedValue({role:"ANALYST", permissions:["analytics.read"]});
  render(<AdminLayout><p>보호된 심사 화면</p></AdminLayout>);
  expect(await screen.findByRole("alert")).toHaveTextContent("권한이 없습니다");
  expect(screen.queryByText("보호된 심사 화면")).not.toBeInTheDocument();
});

it("활동 운영 역할은 관리자 플래그 없이 미션 화면에 접근한다", async () => {
  configureNavigation("/admin/missions"); request.mockResolvedValue({is_admin:false,role:"COORDINATOR",permissions:["missions.manage"]});
  render(<AdminLayout><p>활동 심사</p></AdminLayout>);
  expect(await screen.findByText("활동 심사")).toBeInTheDocument();
});

it("누적 참여와 재확인할 의견으로 다시 방문할 행동을 안내한다", async () => {
  localStorage.setItem("token","session");
  request.mockResolvedValue({approved_activities:3,next_goal:10,notice:"쉬어도 기록은 줄어들지 않아요.",followups:[{id:5,title:"산책길",due_on:"2026-11-03"}],activities:[]});
  render(<CommunityReturn />);
  expect(await screen.findByText("승인된 참여 3회")).toBeInTheDocument();
  expect(screen.getByRole("link",{name:/산책길/})).toHaveAttribute("href","/posts/5");
});
