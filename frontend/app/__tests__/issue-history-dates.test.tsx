jest.mock("../components/AdminOperations", () => ({ __esModule: true, default: () => null }));
import { screen } from "@testing-library/react";
import PostDetailPage from "../posts/[id]/ClientPage";
import AdminPage from "../admin/page";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../components/IssueWorkspace", () => () => null);
jest.mock("../components/CommentThread", () => () => null);
const expected = new Date("2026-11-04T00:30:00Z").toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
const post = { id: 12, title: "이력 날짜 검증", content: "진행 내용", user_id: 1, region_id: 1, post_type: "ISSUE", issue_status: "PARTICIPATING", admin_memo: "처리 진행", created_at: "2026-11-04T00:30:00", is_notice: false };

beforeEach(() => { jest.resetAllMocks(); localStorage.clear(); setUserToken(); configureNavigation("/posts/12", "id=12"); });
afterEach(() => jest.restoreAllMocks());
function responses(date: unknown) {
  jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/users/me")) return jsonResponse({ id: 1, is_admin: true });
    if (url.endsWith("/history")) return jsonResponse([{ id: 1, status: "PARTICIPATING", admin_memo: "이력 메모", created_at: date }]);
    if (url.endsWith("/posts/12")) return jsonResponse(post);
    if (url.endsWith("/like/status")) return jsonResponse({ liked: false, like_count: 0 });
    if (url.endsWith("/follow/status")) return jsonResponse({ following: false, scrap_count: 0 });
    if (url.endsWith("/admin/stats")) return jsonResponse({ stats: { total_posts: 1, total_issues: 1, review: 0, participating: 1, resolved: 0 }, recent_issues: [{ ...post, created_at: date }] });
    return jsonResponse([]);
  });
}

it.each([
  "2026-11-04T00:30:00Z", "2026-11-04T00:30:00.123456Z", "2026-11-04T00:30:00",
  "2026-11-04T09:30:00+09:00", "2026-11-04T00:30:00+00:00", "2026-11-03T19:30:00-05:00",
  "2026-11-04T09:30:00+0900", " 2026-11-04T00:30:00Z ",
])("처리 이력 %s를 중복 시간대 없이 한국 시간으로 표시한다", async value => {
  responses(value); renderWithToast(<PostDetailPage />);
  expect(await screen.findByText("이력 메모")).toBeVisible();
  expect(screen.getByText(expected, { exact: true })).toBeVisible();
  expect(screen.queryByText("Invalid Date")).not.toBeInTheDocument();
});

it.each([null, undefined, "", "broken-date", "2026-99-99T00:30:00Z"])("이력 날짜 %s를 임의 날짜로 바꾸지 않고 안내한다", async value => {
  responses(value); renderWithToast(<PostDetailPage />);
  expect(await screen.findByText("이력 메모")).toBeVisible();
  expect(screen.getByText("날짜 정보 없음")).toBeVisible();
  expect(screen.queryByText("Invalid Date")).not.toBeInTheDocument();
});

it.each(["2026-11-04T00:30:00Z", "2026-11-04T09:30:00+09:00"])("관리자 최근 의견의 날짜 %s도 같은 규칙을 따른다", async value => {
  responses(value); renderWithToast(<AdminPage />);
  expect(await screen.findByText("이력 날짜 검증")).toBeVisible();
  expect(screen.getByText(expected, { exact: true })).toBeVisible();
});

