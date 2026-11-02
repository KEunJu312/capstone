import { fireEvent, screen, waitFor } from "@testing-library/react";
import IssueWorkspace from "../components/IssueWorkspace";
import { accountRequest } from "../lib/api";
import { configureNavigation, renderWithToast } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const base = { brief: null, can_edit: false, can_contribute: false, counts: { EXPERIENCE: 0, EVIDENCE: 0, ALTERNATIVE: 0, CONCERN: 0 }, participant_count: 0, total: 0, items: [], mine: [] };
beforeEach(() => { jest.clearAllMocks(); configureNavigation(); request.mockResolvedValue(base); });

it("정리되지 않은 문제의 초안 생성을 막고 대표성 한계를 안내한다", async () => {
  renderWithToast(<IssueWorkspace postId={1} />);
  expect(await screen.findByRole("button", { name: "제안 초안 만들기" })).toBeDisabled();
  expect(screen.getByText(/지역 전체의 주민 수나 찬성률이 아닙니다/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "문제 정리 시작" })).not.toBeInTheDocument();
});

it("작성자는 구체적인 문제 정리를 저장한다", async () => {
  request.mockResolvedValue({ ...base, can_edit: true });
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "문제 정리 시작" }));
  fireEvent.change(screen.getByLabelText("문제가 발생한 장소"), { target: { value: "공원 입구" } });
  fireEvent.change(screen.getByLabelText("발생·확인 날짜"), { target: { value: "2026-01-01" } });
  fireEvent.change(screen.getByLabelText("누가 어떤 불편을 겪나요?"), { target: { value: "산책하는 주민" } });
  fireEvent.change(screen.getByLabelText("어떤 변화를 요청하나요?"), { target: { value: "수거 일정 변경" } });
  fireEvent.click(screen.getByRole("button", { name: "문제 정리 저장" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/posts/1/workspace/brief", expect.objectContaining({ method: "PUT", body: JSON.stringify({ location: "공원 입구", observed_on: "2026-01-01", affected: "산책하는 주민", desired_change: "수거 일정 변경", revision: 0 }) })));
});

it("기존 내 의견을 종류별로 불러와 수정하며 중복 참여를 유도하지 않는다", async () => {
  request.mockResolvedValue({ ...base, can_contribute: true, mine: [{ id: 3, kind: "CONCERN", content: "악취 우려", observed_on: null }] });
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.change(await screen.findByLabelText("의견 종류"), { target: { value: "CONCERN" } });
  expect(screen.getByLabelText("의견 내용")).toHaveValue("악취 우려");
  fireEvent.click(screen.getByRole("button", { name: "내 의견 저장" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/posts/1/workspace/contributions/CONCERN", expect.objectContaining({ method: "PUT" })));
});

it("출처 검토 전 다운로드를 막고 초안을 텍스트로만 표시한다", async () => {
  request.mockImplementation(async path => path.endsWith("/proposal") ? { text: "의견 #3 <script>실행하지 않음</script>" } : { ...base, brief: { location: "공원", observed_on: "2026-01-01", affected: "주민", desired_change: "청소", revision: 1 } });
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "제안 초안 만들기" }));
  expect(await screen.findByLabelText("제안 초안 미리보기")).toHaveTextContent("<script>실행하지 않음</script>");
  const download = screen.getByRole("button", { name: "제안 초안 내려받기 (.txt)" });
  expect(download).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox")); expect(download).toBeEnabled();
});

it("불러오기 실패 후 다시 시도할 수 있다", async () => {
  request.mockRejectedValueOnce(new Error("연결 실패"));
  renderWithToast(<IssueWorkspace postId={1} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("연결 실패");
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(await screen.findByRole("heading", { name: "함께 만드는 지역 제안" })).toBeInTheDocument();
});
