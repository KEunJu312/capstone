import { fireEvent, screen, waitFor } from "@testing-library/react";
import PostsPage from "../posts/page";
import { apiErrorMessage } from "../lib/api";
import { todayInKorea } from "../components/IssueBriefFields";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); configureNavigation(); setUserToken(); });
afterEach(() => jest.restoreAllMocks());

it("생활 의견은 본문만으로 등록하고 작성한 글에서 제출 준비를 이어간다", async () => {
  const router = configureNavigation();
  const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input).endsWith("/regions")) return jsonResponse([{ id: 1, name: "기흥구" }]);
    if (String(input).endsWith("/users/me")) return jsonResponse({ id: 7, region_id: 1 });
    if (init?.method === "POST") return jsonResponse({ id: 12 });
    return jsonResponse({ items: [], total_pages: 1, current_page: 1 });
  });
  renderWithToast(<PostsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "글쓰기" }));
  fireEvent.change(screen.getByLabelText("게시판 분류"), { target: { value: "ISSUE" } });
  fireEvent.change(screen.getByLabelText("제목"), { target: { value: "주민 참여 제도" } });
  fireEvent.change(screen.getByPlaceholderText("어떤 일이 있었고, 어떤 점이 불편했나요?"), { target: { value: "공개 조회 제도를 제안합니다." } });
  expect(screen.queryByLabelText("발생 장소")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "게시물 등록하기" }));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/posts/detail?id=12"));
  const request = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
  expect(JSON.parse(String(request[1]?.body))).not.toHaveProperty("issue_brief");
});

it.each([false, true])("생활 의견은 사진 유무와 관계없이 문제 정보를 함께 전송한다: %s", async photo => {
  const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/regions")) return jsonResponse([{ id: 1, name: "기흥구" }]);
    if (url.endsWith("/users/me")) return jsonResponse({ id: 7, region_id: 1, is_admin: false });
    if (init?.method === "POST") return jsonResponse({ id: 12 });
    return jsonResponse({ items: [], total_pages: 1, current_page: 1 });
  });
  renderWithToast(<PostsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "글쓰기" }));
  expect(screen.queryByLabelText("발생 장소")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("게시판 분류"), { target: { value: "ISSUE" } });
  expect(screen.queryByLabelText("발생 장소")).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("장소·날짜·요청 사항 추가 (선택)"));
  fireEvent.change(screen.getByPlaceholderText("게시물의 제목을 입력해 주세요."), { target: { value: "공원 입구" } });
  fireEvent.change(screen.getByPlaceholderText("어떤 일이 있었고, 어떤 점이 불편했나요?"), { target: { value: "통행이 불편합니다." } });
  fireEvent.change(screen.getByLabelText("발생 장소"), { target: { value: "공원" } });
  const date = screen.getByLabelText("발생·확인 날짜");
  expect(date).toHaveAttribute("max", todayInKorea());
  fireEvent.change(date, { target: { value: "2026-01-01" } });
  expect(screen.getByLabelText("영향받는 대상 (선택)")).not.toBeRequired();
  expect(screen.getByLabelText("원하는 변화 (선택)")).not.toBeRequired();
  if (photo) {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: jest.fn(() => "blob:fixture") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: jest.fn() });
    fireEvent.change(screen.getByLabelText("사진 첨부 (선택)"), { target: { files: [new File(["fixture"], "test.png", { type: "image/png" })] } });
  }
  fireEvent.click(screen.getByRole("button", { name: "게시물 등록하기" }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
  const [url, init] = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
  expect(String(url)).toMatch(photo ? /\/posts\/with-image$/ : /\/posts$/);
  const brief = photo ? JSON.parse(String((init?.body as FormData).get("issue_brief"))) : JSON.parse(String(init?.body)).issue_brief;
  expect(brief).toEqual({ location: "공원", observed_on: "2026-01-01", affected: "", desired_change: "", success_criterion: "" });
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});

it("미래 날짜 오류는 공통 문구 대신 날짜 확인 안내로 표시한다", () => {
  const response = { message: "입력값을 확인해 주세요.", detail: [{ loc: ["body", "issue_brief", "observed_on"], type: "issue_future_date" }] };
  expect(apiErrorMessage(response, undefined, 422)).toBe("발생·확인 날짜를 확인해 주세요. 오늘 이후 날짜는 선택할 수 없습니다.");
});

it("날짜 파싱 오류도 필드명으로 안내하며 원문을 노출하지 않는다", () => {
  const response = { message: "입력값을 확인해 주세요.", detail: [{ loc: ["body", "observed_on"], type: "date_from_datetime_parsing", input: "민감한 원문" }] };
  expect(apiErrorMessage(response, undefined, 422)).toBe("발생·확인 날짜 입력값을 확인해 주세요.");
});
