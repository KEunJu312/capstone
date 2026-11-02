import { fireEvent, screen, waitFor } from "@testing-library/react";
import IssueProposal from "../components/IssueProposal";
import { accountRequest } from "../lib/api";
import { render } from "@testing-library/react";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const draft = { fingerprint: "a".repeat(64), document: { title: "문제", problem: "통행 불편", location: "공원", observed_on: "2026-01-01",
  candidates: [{ ref: "brief:1", label: "작성자의 요청", text: "수거 일정 조정" }], checks: ["확인할 출처가 필요합니다."],
  sources: [{ ref: "opinion:2", label: "의견 #2", kind: "EXPERIENCE", text: "주말에 보았습니다.", observed_on: "2026-01-01", updated_at: "2026-01-01T00:00:00" },
    { ref: "opinion:3", label: "의견 #3", kind: "CONCERN", text: "<script>악취 우려</script>", observed_on: null, updated_at: "2026-01-01T00:00:00" }] } };
beforeEach(() => { jest.clearAllMocks(); request.mockResolvedValue(draft); });

it("해결안과 출처를 검토하며 자동 연결이나 사실 확정을 하지 않는다", async () => {
  render(<IssueProposal postId={1} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제안 초안 만들기" }));
  expect(await screen.findByText("수거 일정 조정")).toBeInTheDocument();
  expect(screen.getByText("확인할 출처가 필요합니다.")).toBeInTheDocument();
  expect(screen.getAllByText("아직 연결하지 않았습니다.")).toHaveLength(2);
  expect(screen.getByRole("button", { name: "검토 초안 내려받기 (.txt)" })).toBeDisabled();
  expect(document.querySelector("script")).toBeNull();
});

it("검토한 출처만 서버에 보내 검증된 텍스트를 내려받는다", async () => {
  const create = jest.fn(() => "blob:fixture");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: jest.fn() });
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  request.mockImplementation(async path => path.endsWith("/export") ? { text: "검증한 초안" } : draft);
  render(<IssueProposal postId={1} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제안 초안 만들기" }));
  await screen.findByText("수거 일정 조정");
  fireEvent.click(screen.getByLabelText("의견 #2 연결"));
  fireEvent.click(screen.getByLabelText("의견 #3 연결"));
  fireEvent.change(screen.getByLabelText("추가로 확인할 질문 (선택)"), { target: { value: "수거 시간을 확인했나요?" } });
  fireEvent.click(screen.getByLabelText("내용·출처 연결·개인정보를 검토했습니다."));
  fireEvent.click(screen.getByRole("button", { name: "검토 초안 내려받기 (.txt)" }));
  await waitFor(() => expect(click).toHaveBeenCalled());
  expect(request).toHaveBeenCalledWith("/posts/1/workspace/proposal/export", { method: "POST", body: JSON.stringify({ fingerprint: draft.fingerprint,
    reviews: [{ candidate_ref: "brief:1", support_refs: ["opinion:2"], concern_refs: ["opinion:3"], question: "수거 시간을 확인했나요?" }] }) });
  click.mockRestore();
});

it("원문 변경 거부 시 파일을 생성하지 않고 재검토를 요구한다", async () => {
  request.mockImplementation(async path => { if (path.endsWith("/export")) throw new Error("원문이나 공개 범위가 바뀌었습니다. 초안을 다시 만들어 검토해 주세요."); return draft; });
  render(<IssueProposal postId={1} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제안 초안 만들기" }));
  await screen.findByText("수거 일정 조정");
  fireEvent.click(screen.getByLabelText("내용·출처 연결·개인정보를 검토했습니다."));
  fireEvent.click(screen.getByRole("button", { name: "검토 초안 내려받기 (.txt)" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("원문이나 공개 범위가 바뀌었습니다");
  expect(screen.getByRole("button", { name: "검토 초안 내려받기 (.txt)" })).toBeDisabled();
});

it("연결을 변경하면 검토 확인을 초기화하고 다시 만들면 연결도 초기화한다", async () => {
  render(<IssueProposal postId={1} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제안 초안 만들기" }));
  await screen.findByText("수거 일정 조정");
  fireEvent.click(screen.getByLabelText("내용·출처 연결·개인정보를 검토했습니다."));
  fireEvent.click(screen.getByLabelText("의견 #2 연결"));
  expect(screen.getByLabelText("내용·출처 연결·개인정보를 검토했습니다.")).not.toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 만들기" }));
  await waitFor(() => expect(screen.getByLabelText("의견 #2 연결")).not.toBeChecked());
});
