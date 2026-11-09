import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IssueSubmissionDraft from "../components/IssueSubmissionDraft";
import { accountRequest } from "../lib/api";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const initial = { title: "공원 입구", body: "발생 장소: 공원\n통행이 불편합니다.", request_is_default: true };
const copied = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copied } });
  copied.mockResolvedValue(undefined);
  request.mockResolvedValue({ ...initial, text: `제목: ${initial.title}\n\n${initial.body}` });
});
function setup() {
  const onEdit = jest.fn();
  const view = render(<IssueSubmissionDraft postId={7} fingerprint={"a".repeat(64)} initial={initial} stale={false} onEdit={onEdit} />);
  return { ...view, onEdit };
}
function review() { fireEvent.click(screen.getByRole("checkbox")); }
it("기존 내용으로 시작해 확인 후 본문만 복사하고 접수처를 안내한다", async () => {
  setup(); expect(screen.getByLabelText("제출 본문")).toHaveValue(initial.body);
  expect(screen.queryByRole("button", { name: "제출용 파일 (.txt)" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("파일 저장·다른 접수 방법"));
  expect(screen.getByRole("button", { name: "제출용 파일 (.txt)" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "본문 복사" })).toBeDisabled();
  review(); fireEvent.click(screen.getByRole("button", { name: "본문 복사" }));
  await waitFor(() => expect(copied).toHaveBeenCalledWith(initial.body));
  expect(request).toHaveBeenCalledWith("/posts/7/workspace/proposal/submission-text", expect.objectContaining({ method: "POST" }));
  expect(screen.getByRole("link", { name: /용인시 민원신청/ })).toHaveAttribute("href", "https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do");
});
it("수정하면 확인을 해제하며 공백·초과 입력은 내보내지 않는다", () => {
  const { onEdit } = setup(); review();
  fireEvent.change(screen.getByLabelText("제출 제목"), { target: { value: " " } });
  expect(onEdit).toHaveBeenCalled(); expect(screen.getByRole("checkbox")).not.toBeChecked(); review();
  expect(screen.getByRole("button", { name: "본문 복사" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("제출 제목"), { target: { value: "가".repeat(201) } }); review();
  expect(screen.getByRole("button", { name: "본문 복사" })).toBeDisabled();
});
it("원문 변경과 복사 권한 거부를 성공으로 표시하지 않고 편집을 보존한다", async () => {
  setup(); request.mockRejectedValueOnce(new Error("원문이나 공개 범위가 바뀌었습니다."));
  review(); fireEvent.click(screen.getByRole("button", { name: "본문 복사" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("원문이나 공개 범위"); expect(copied).not.toHaveBeenCalled();
  expect(screen.getByLabelText("제출 본문")).toHaveValue(initial.body);
  copied.mockRejectedValueOnce(new Error("NotAllowed")); review(); fireEvent.click(screen.getByRole("button", { name: "본문 복사" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("자동 복사가 차단");
});
it("주변 의견 변경 후 다시 생성하기 전에는 복사할 수 없다", () => {
  const { rerender, onEdit } = setup(); review();
  rerender(<IssueSubmissionDraft postId={7} fingerprint={"a".repeat(64)} initial={initial} stale onEdit={onEdit} />);
  expect(screen.getByRole("button", { name: "본문 복사" })).toBeDisabled();
});
