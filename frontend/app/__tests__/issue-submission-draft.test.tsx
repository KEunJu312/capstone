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
function edit() { fireEvent.click(screen.getByRole("button", { name: "내용 수정" })); }
async function prepare() { fireEvent.click(screen.getByRole("button", { name: "확인하고 접수처 보기" })); await screen.findByRole("button", { name: "본문 복사" }); }

it("입력칸 대신 문안을 보여주며 한 번의 확인과 서버 검증 후 접수처를 안내한다", async () => {
  setup(); expect(screen.getByRole("article", { name: "초안 미리보기" })).toHaveTextContent(initial.body.replace("\n", " "));
  expect(screen.getByLabelText("제출 본문")).not.toBeVisible();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /용인시 민원신청/ })).not.toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
  await prepare();
  expect(request).toHaveBeenCalledWith("/posts/7/workspace/proposal/submission-text", expect.objectContaining({ method: "POST" }));
  fireEvent.click(screen.getByText("서식·파일·다른 접수 방법"));
  expect(screen.getByRole("button", { name: "제출용 파일 (.txt)" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "본문 복사" }));
  await waitFor(() => expect(copied).toHaveBeenCalledWith(initial.body));
  expect(screen.getByRole("button", { name: "본문 복사" })).toHaveTextContent("본문 복사됨");
  expect(screen.getByRole("link", { name: /용인시 민원신청/ })).toHaveAttribute("href", "https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do");
});
it("수정은 명시적으로 열고 공백·초과 입력은 내보내지 않는다", () => {
  const { onEdit } = setup(); edit();
  expect(screen.getByLabelText("제출 본문")).toHaveFocus();
  fireEvent.change(screen.getByLabelText("제출 제목"), { target: { value: " " } });
  expect(onEdit).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "확인하고 접수처 보기" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("제출 제목"), { target: { value: "가".repeat(201) } });
  expect(screen.getByRole("button", { name: "확인하고 접수처 보기" })).toBeDisabled();
  expect(request).not.toHaveBeenCalled();
});
it("원문 변경과 복사 권한 거부를 성공으로 표시하지 않고 직접 복사할 입력을 연다", async () => {
  setup(); request.mockRejectedValueOnce(new Error("원문이나 공개 범위가 바뀌었습니다."));
  fireEvent.click(screen.getByRole("button", { name: "확인하고 접수처 보기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("원문이나 공개 범위"); expect(copied).not.toHaveBeenCalled();
  expect(screen.getByLabelText("제출 본문")).toHaveValue(initial.body);
  copied.mockRejectedValueOnce(new Error("NotAllowed")); await prepare(); fireEvent.click(screen.getByRole("button", { name: "본문 복사" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("자동 복사가 차단");
  expect(screen.getByLabelText("제출 본문")).toBeVisible();
  expect(screen.getByLabelText("제출 본문")).toHaveFocus();
});
it("주변 의견 변경 후 다시 생성하기 전에는 복사할 수 없다", () => {
  const { rerender, onEdit } = setup();
  rerender(<IssueSubmissionDraft postId={7} fingerprint={"a".repeat(64)} initial={initial} stale onEdit={onEdit} />);
  expect(screen.getByRole("button", { name: "확인하고 접수처 보기" })).toBeDisabled();
});
it("돌아와도 편집을 보존하고 수정된 문안을 다시 서버에서 검증한다", async () => {
  setup(); edit(); fireEvent.change(screen.getByLabelText("제출 본문"), { target: { value: "현장 확인 후 보수를 요청합니다." } });
  await prepare();
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 확인" }));
  expect(screen.getByRole("article", { name: "초안 미리보기" })).toHaveTextContent("현장 확인 후 보수를 요청합니다.");
  edit(); fireEvent.change(screen.getByLabelText("제출 본문"), { target: { value: "다시 수정" } });
  await prepare();
  expect(JSON.parse(request.mock.calls[1][1]!.body as string).body).toBe("다시 수정");
  expect(screen.getByRole("button", { name: "본문 복사" })).not.toHaveTextContent("복사됨");
});
it("접수 준비 이후 원문이 바뀌면 복사와 접수 이동을 막는다", async () => {
  const view=setup(); await prepare();
  view.rerender(<IssueSubmissionDraft postId={7} fingerprint={"a".repeat(64)} initial={initial} stale onEdit={view.onEdit} />);
  expect(screen.getByRole("button", { name: "본문 복사" })).toBeDisabled();
  expect(screen.getByText(/용인시 민원신청 안내/)).not.toHaveAttribute("href");
});
it("검증 요청 중에는 중복 접수 준비와 편집을 막는다", async () => {
  let resolve!: (value: unknown) => void;
  request.mockImplementationOnce(() => new Promise(r => { resolve=r; }));
  setup(); fireEvent.click(screen.getByRole("button", {name:"확인하고 접수처 보기"}));
  expect(screen.getByRole("button", {name:"확인 중…"})).toBeDisabled();
  expect(screen.getByRole("button", {name:"내용 수정"})).toBeDisabled();
  resolve(initial);
  expect(await screen.findByRole("heading", {name:"접수처는 국민신문고입니다"})).toHaveFocus();
  expect(request).toHaveBeenCalledTimes(1);
});
