import { fireEvent, screen } from "@testing-library/react";
import PostDetailPage from "../posts/[id]/ClientPage";
import AdminPage from "../admin/page";
import IssueProposal from "../components/IssueProposal";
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
    if (url.endsWith("/workspace/proposal")) return jsonResponse({ fingerprint: "a".repeat(64), can_save: false, history: [{ revision: 1, mine: true, editor_role: "작성자", created_at: date }], document: { title: "초안", problem: "불편", location: "공원", observed_on: "2026-11-04", checks: [], sources: [], candidates: [], activities: [] } });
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

it.each(["2026-11-04T00:30:00Z", "2026-11-04T09:30:00+09:00"])("제안서 저장 이력 날짜 %s를 읽는다", async value => {
  responses(value); renderWithToast(<IssueProposal postId={12} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  fireEvent.click(await screen.findByText("공동 검토·실행 계획 (선택)"));
  expect(await screen.findByText("저장 이력 (최근 20개)")).toBeInTheDocument();
  expect(screen.getByText(new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))).toBeInTheDocument();
});
