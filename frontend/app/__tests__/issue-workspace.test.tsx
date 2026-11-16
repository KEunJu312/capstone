import { fireEvent, screen, waitFor } from "@testing-library/react";
import IssueWorkspace from "../components/IssueWorkspace";
import { accountRequest } from "../lib/api";
import { configureNavigation, renderWithToast } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const base = { brief: null, can_edit: false, can_contribute: false, counts: { EXPERIENCE: 0, EVIDENCE: 0, ALTERNATIVE: 0, CONCERN: 0 }, participant_count: 0, total: 0, items: [], mine: [] };
beforeEach(() => { jest.clearAllMocks(); window.location.hash = ""; Element.prototype.scrollIntoView = jest.fn(); configureNavigation(); request.mockResolvedValue(base); });

it("정리되지 않은 문제의 초안 생성을 막고 공식 민원 아님을 안내한다", async () => {
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "제출 준비" }));
  expect(await screen.findByRole("button", { name: "제출 초안 만들기" })).toBeDisabled();
  expect(screen.getByText("이웃의 의견을 모으고, 용인시에 전달할 내용을 준비합니다.")).toBeVisible();
  expect(screen.getByText(/접수는 공식 사이트에서 진행합니다/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "문제 정보 보완" })).not.toBeInTheDocument();
});

it("작성자는 구체적인 문제 정리를 저장한다", async () => {
  request.mockResolvedValue({ ...base, can_edit: true });
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "제출 준비" }));
  expect(await screen.findByRole("button", { name: "제출 초안 만들기" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "문제 정보 보완" })).not.toBeInTheDocument();
  expect(screen.queryByText("원문에 보탠 문제 정보")).not.toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "의견 모으기" }));
  fireEvent.click(await screen.findByText("원문에 보탠 문제 정보"));
  fireEvent.click(await screen.findByRole("button", { name: "문제 정보 보완" }));
  fireEvent.change(screen.getByLabelText("발생 장소"), { target: { value: "공원 입구" } });
  fireEvent.change(screen.getByLabelText("발생·확인 날짜"), { target: { value: "2026-01-01" } });
  fireEvent.change(screen.getByLabelText("영향받는 대상 (선택)"), { target: { value: "산책하는 주민" } });
  fireEvent.change(screen.getByLabelText("원하는 변화 (선택)"), { target: { value: "수거 일정 변경" } });
  fireEvent.click(screen.getByRole("button", { name: "문제 정보 저장" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/posts/1/workspace/brief", expect.objectContaining({ method: "PUT", body: JSON.stringify({ location: "공원 입구", observed_on: "2026-01-01", affected: "산책하는 주민", desired_change: "수거 일정 변경", revision: 0 }) })));
});

it("기존 내 의견을 종류별로 불러와 수정하며 중복 참여를 유도하지 않는다", async () => {
  request.mockResolvedValue({ ...base, can_contribute: true, mine: [{ id: 3, kind: "CONCERN", content: "악취 우려", observed_on: null }] });
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "의견 보태기" }));
  fireEvent.change(await screen.findByLabelText("의견 종류"), { target: { value: "CONCERN" } });
  expect(screen.getByLabelText("의견 내용")).toHaveValue("악취 우려");
  fireEvent.click(screen.getByRole("button", { name: "내 의견 저장" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/posts/1/workspace/contributions/CONCERN", expect.objectContaining({ method: "PUT" })));
});

it("불러오기 실패 후 다시 시도할 수 있다", async () => {
  request.mockRejectedValueOnce(new Error("연결 실패"));
  renderWithToast(<IssueWorkspace postId={1} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("연결 실패");
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(await screen.findByRole("heading", { name: "함께 만드는 지역 제안" })).toBeInTheDocument();
});

it("저장 후 입력을 비우고 닫으며 저장한 의견은 수정 버튼으로 다시 연다", async () => {
  const own = { id: 3, kind: "EXPERIENCE", content: "공원 입구 통행 불편", observed_on: "2026-01-01", mine: true, can_delete: true };
  request.mockImplementation(async path => String(path).includes("/outcomes") || String(path).includes("/submissions") ? { can_edit: false, total: 0, items: [] } : { ...base, can_contribute: true, mine: [own], items: [own] });
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "의견 수정" }));
  expect(screen.getByLabelText("의견 내용")).toHaveValue(own.content);
  fireEvent.click(screen.getByRole("button", { name: "내 의견 저장" }));
  await waitFor(() => expect(screen.getByLabelText("의견 내용")).not.toBeVisible());
  fireEvent.click(screen.getByRole("button", { name: "의견 보태기" }));
  expect(screen.getByLabelText("의견 내용")).toHaveValue("");
  expect(screen.getByLabelText("확인 날짜 (필수)")).toHaveValue("");
  expect(screen.getByLabelText("의견 종류")).toHaveValue("EXPERIENCE");
  fireEvent.change(screen.getByLabelText("의견 내용"), { target: { value: "실패해도 남길 내용" } });
  fireEvent.change(screen.getByLabelText("확인 날짜 (필수)"), { target: { value: "2026-01-01" } });
  request.mockRejectedValueOnce(new Error("저장 실패"));
  fireEvent.click(screen.getByRole("button", { name: "내 의견 저장" }));
  await screen.findByText("저장 실패");
  expect(screen.getByLabelText("의견 내용")).toHaveValue("실패해도 남길 내용");
  expect(screen.getByLabelText("의견 내용")).toBeVisible();
});

it("단계를 옮겨도 작성 중 의견을 유지하고 현재 영역으로 초점을 옮긴다", async () => {
  request.mockResolvedValue({ ...base, can_contribute: true });
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "의견 보태기" }));
  fireEvent.change(screen.getByLabelText("의견 내용"), { target: { value: "아직 저장하지 않은 경험" } });
  fireEvent.click(screen.getByRole("button", { name: "제출 준비하기" }));
  expect(screen.getByRole("region", { name: "제출 준비" })).toHaveFocus();
  expect(screen.getByLabelText("의견 내용")).not.toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "의견 모으기" }));
  expect(screen.getByLabelText("의견 내용")).toHaveValue("아직 저장하지 않은 경험");
  expect(screen.getByRole("button", { name: "의견 모으기" })).toHaveAttribute("aria-current", "step");
  expect(request.mock.calls.filter(([,options]) => options?.method)).toHaveLength(0);
});

it("관리자의 결과 확인 앵커로 들어오면 변화 확인을 연다", async () => {
  window.location.hash = "issue-outcomes";
  renderWithToast(<IssueWorkspace postId={1} />);
  expect(await screen.findByRole("button", { name: "변화 확인" })).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("region", { name: "변화 확인" })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "의견 모으기" }));
  expect(window.location.hash).toBe("");
});

it("의견 목록 갱신에 실패해도 작성 중인 화면을 없애지 않는다", async () => {
  request.mockResolvedValue({...base, can_contribute:true, total:21});
  renderWithToast(<IssueWorkspace postId={1} />);
  fireEvent.click(await screen.findByRole("button", {name:"의견 보태기"}));
  fireEvent.change(screen.getByLabelText("의견 내용"), {target:{value:"보관할 의견"}});
  request.mockRejectedValueOnce(new Error("목록 갱신 실패"));
  fireEvent.click(screen.getByRole("button", {name:"다음"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("목록 갱신 실패");
  expect(screen.getByLabelText("의견 내용")).toHaveValue("보관할 의견");
});
