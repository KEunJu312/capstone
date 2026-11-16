import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import PostsPage from "../posts/page";
import VolunteerPage from "../volunteers/page";
import HomePage from "../page";
import LoginPage from "../login/page";
import { readBrowseRegion, saveBrowseRegion, resetBrowseRegion, type RegionFilter } from "../lib/region";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../components/VerificationNotice", () => ({ __esModule: true, default: () => null }));
jest.mock("../components/HomeMissionWidget", () => ({ __esModule: true, default: () => null }));
jest.mock("../components/CommunityDragon", () => ({ __esModule: true, default: () => null }));
jest.mock("../components/LocalNews", () => ({ __esModule: true, default: () => null }));

const home = { district: "수지구" };
const key = "moyeoyong-browse-region";
const regions = ["기흥구", "수지구", "처인구"].map((district, i) => ({ id: i + 1, name: `경기도 용인시 ${district}` }));
let calls: URL[];
beforeEach(() => {
  localStorage.clear(); jest.restoreAllMocks(); configureNavigation(); window.history.replaceState({}, "", "/"); calls = [];
  jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = new URL(String(input)); calls.push(url);
    return jsonResponse(url.pathname === "/regions" ? regions : url.pathname === "/users/me" ? {id:7, region_id:2} : url.pathname === "/posts/hot" ? [] : {items:[],total_pages:1,current_page:1});
  });
});

it.each<RegionFilter>(["all", {district:"기흥구"}, {district:"수지구"}, {district:"처인구"}])("선택 %j 저장·복원과 새 로그인 초기화", selected => {
  expect(readBrowseRegion(home).selected).toEqual(home);
  saveBrowseRegion(selected, home);
  expect(readBrowseRegion({district:"기흥구"}).selected).toEqual(selected);
  expect(readBrowseRegion().previous).toEqual(selected === "all" ? home : selected);
  resetBrowseRegion(); expect(readBrowseRegion(home).selected).toEqual(home);
});

it.each(["null", "{}", "[]", "not json", '{"selected":"서울","previous":{"district":"기흥구"}}', '{"selected":{"district":["수지구"]},"previous":{"district":"기흥구"}}', '{"selected":"all","previous":null}'])("잘못된 저장 값 %s는 가입 지역으로 복구", raw => {
  localStorage.setItem(key, raw); expect(readBrowseRegion(home).selected).toEqual(home);
});

it("저장 접근 거절 시에도 읽기·저장·초기화가 예외를 전파하지 않는다", () => {
  for (const method of ["getItem", "setItem", "removeItem"] as const) jest.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error("blocked"); });
  expect(readBrowseRegion(home).selected).toEqual(home);
  expect(() => saveBrowseRegion("all", home)).not.toThrow(); expect(resetBrowseRegion).not.toThrow();
});

it.each(["all", "기흥구", "처인구"])("게시판 왕복·홈에서도 조회 지역 %s 유지", async district => {
  setUserToken();
  let view = renderWithToast(<PostsPage />);
  await screen.findByRole("heading", {name:"수지구 동네 소식"});
  if (district === "all") fireEvent.click(screen.getByRole("button", {name:"용인시 전체 보기"}));
  else {
    fireEvent.click(screen.getByRole("button", {name:"지역 선택"}));
    fireEvent.change(screen.getByLabelText("구"), {target:{value:district}});
    fireEvent.click(screen.getByRole("button", {name:"이 지역으로 보기"}));
  }
  await waitFor(() => expect(readBrowseRegion().selected).toEqual(district === "all" ? "all" : {district}));
  view.unmount(); view = renderWithToast(<VolunteerPage />);
  await screen.findByRole("heading", {name:`${district === "all" ? "용인시 전체" : district} 지역 참여`});
  await waitFor(() => expect(calls.some(url=>url.pathname==="/volunteers" && (url.searchParams.get("district") || "all")===district)).toBe(true));
  expect(calls.some(url=>url.searchParams.get("post_type")==="ISSUE")).toBe(false);
  view.unmount(); view = renderWithToast(<HomePage />);
  await waitFor(()=>expect(document.querySelector('.home-badge')).toHaveTextContent(district === "all" ? "용인시" : district));
  const id = regions.find(row=>row.name.endsWith(district))?.id;
  await waitFor(()=>expect(calls.some(url=>url.pathname==="/volunteers" && url.searchParams.get("region_id") === (id ? String(id) : null))).toBe(true));
  view.unmount(); renderWithToast(<PostsPage />);
  await screen.findByRole("heading", {name:`${district === "all" ? "용인시 전체" : district} 동네 소식`});
});

it("초기 회원 조회 중 지역을 바꾸어도 늦은 응답이 선택을 덮어쓰지 않는다", async () => {
  setUserToken(); let resolve!: (response: Response) => void;
  jest.mocked(globalThis.fetch).mockImplementation(async input => String(input).endsWith('/users/me') ? new Promise(done=>{resolve=done;}) : jsonResponse(String(input).endsWith('/regions') ? regions : {items:[],total_pages:1,current_page:1}));
  renderWithToast(<PostsPage />);
  fireEvent.click(screen.getByRole("button",{name:"지역 선택"}));
  fireEvent.change(screen.getByLabelText("구"),{target:{value:"처인구"}});
  fireEvent.click(screen.getByRole("button",{name:"이 지역으로 보기"}));
  await act(async()=>resolve(jsonResponse({id:7,region_id:2})));
  expect(screen.getByRole("heading",{name:"처인구 동네 소식"})).toBeInTheDocument();
});

it.each([true, false])("일반 로그인 성공=%s일 때만 조회 선택 초기화", async success => {
  saveBrowseRegion("all", home);
  jest.mocked(globalThis.fetch).mockResolvedValue(jsonResponse(success ? {access_token:"browser-session"} : {detail:"로그인 실패"}, success ? 200 : 400));
  renderWithToast(<LoginPage />);
  fireEvent.change(screen.getByLabelText("이메일"),{target:{value:"resident@example.com"}});
  fireEvent.change(screen.getByLabelText("비밀번호"),{target:{value:"test-only-password"}});
  fireEvent.click(screen.getByRole("button",{name:"로그인"}));
  await screen.findByText(success ? "로그인되었습니다." : "로그인 실패");
  expect(readBrowseRegion(home).selected).toEqual(success ? home : "all");
});

it("초기 회원 응답보다 먼저 선택한 탭의 목록을 기본 탭으로 되돌리지 않는다", async () => {
  setUserToken(); let resolve!: (response: Response) => void;
  jest.mocked(globalThis.fetch).mockImplementation(async input => {
    const url = new URL(String(input)); calls.push(url);
    return url.pathname === '/users/me' ? new Promise(done=>{resolve=done;}) : jsonResponse(url.pathname === '/regions' ? regions : {items:[],total_pages:1,current_page:1});
  });
  renderWithToast(<PostsPage />);
  fireEvent.click(screen.getByRole('button',{name:'생활 의견',exact:true}));
  await act(async()=>resolve(jsonResponse({id:7,region_id:2})));
  const posts = calls.filter(url=>url.pathname==='/posts');
  expect(posts).toHaveLength(1); expect(posts[0].searchParams.get('post_type')).toBe('ISSUE');
});
