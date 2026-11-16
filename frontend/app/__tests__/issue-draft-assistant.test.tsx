import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IssueDraftAssistant from "../components/IssueDraftAssistant";
import IssueProposal from "../components/IssueProposal";
import { accountRequest } from "../lib/api";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const destination = { kind: "complaint", title: "용인시 민원신청 안내", url: "https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do", reason: "현장 확인 요청" };
const result = { fingerprint: "a".repeat(64), mode: "basic", notice: "기본 작성 도우미로 정리했습니다.", question: null, draft: { title: "공원", body: "현장 확인 요청", request_is_default: false }, destination };
const question = { ...result, context: "signed-context", draft: null, question: { field: "request", text: "어떤 조치를 원하나요?" } };
beforeEach(() => { request.mockReset(); request.mockResolvedValue(result); });

it("선택 없이 자동 추천하고 필요한 경우에만 시민제안 서식으로 바꾼다", async () => {
  request.mockResolvedValue({ ...result, destination: { kind: "proposal", title: "용인시 시민제안 안내", url: "https://www.yongin.go.kr/citizen/proposal/BD_selectProposalReq.do?mCode=PC001", reason: "정책 개선", form: {
    name: "용인시 별지 제1호서식", version: "2023.7.31. 개정", source_url: "https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=1842225", download_url: "/forms/yongin-citizen-proposal-20230731.hwp",
  } } });
  render(<IssueDraftAssistant postId={7} sourceVersion={0} available={false} />);
  expect(screen.getByLabelText("접수 유형")).toHaveValue("auto");
  fireEvent.click(screen.getByText("접수 유형 변경"));
  fireEvent.change(screen.getByLabelText("접수 유형"), { target: { value: "proposal" } });
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  await screen.findByLabelText("제출 본문");
  expect(JSON.parse(request.mock.calls[0][1]!.body as string)).toMatchObject({kind: "proposal"});
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "확인하고 접수처 보기" }));
  await screen.findByRole("button", { name: "본문 복사" });
  fireEvent.click(screen.getByText("서식·파일·다른 접수 방법"));
  expect(screen.getByRole("link", { name: "용인시 제안서 원본 (.hwp)" })).toHaveAttribute("href", "/forms/yongin-citizen-proposal-20230731.hwp");
  expect(screen.getByText(/2023.7.31. 개정/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 확인" }));
  fireEvent.click(screen.getByRole("button", { name: "처음부터 다시 작성" }));
  fireEvent.click(screen.getByRole("button", { name: "계속 작성" }));
  expect(screen.getByLabelText("제출 본문")).toHaveValue(result.draft.body);
  fireEvent.click(screen.getByRole("button", { name: "처음부터 다시 작성" }));
  fireEvent.click(screen.getByRole("button", { name: "다시 시작" }));
  expect(screen.getByLabelText("접수 유형")).toHaveValue("auto");
});

it("기존 문제 정보 없이도 시작하고 기본 도우미를 AI로 표시하지 않는다", async () => {
  render(<IssueProposal postId={7} enabled={false} canAssist />);
  expect(screen.getByText(/입력한 내용을 기본 서식으로 정리합니다/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  expect(await screen.findByLabelText("제출 본문")).toHaveValue("현장 확인 요청");
  expect(JSON.parse(request.mock.calls[0][1]!.body as string).use_ai).toBe(false);
  expect(screen.getByText(/기본 작성 도우미로 정리/)).toBeInTheDocument();
});

it("부족한 질문에 답한 뒤 바로 초안을 받고 확인 후 내보낸다", async () => {
  request.mockResolvedValueOnce(question);
  const copied = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copied } });
  render(<IssueDraftAssistant postId={7} sourceVersion={0} available />);
  expect(screen.queryByLabelText("초안 준비 단계")).not.toBeInTheDocument();
  expect(screen.getByText(/Google Gemini/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  fireEvent.change(await screen.findByLabelText("어떤 조치를 원하나요?"), { target: { value: "수거 요청" } });
  expect(screen.getByText("정보 확인")).toHaveAttribute("aria-current", "step");
  fireEvent.click(screen.getByRole("button", { name: "계속" }));
  await screen.findByLabelText("제출 본문");
  expect(screen.getByText("초안 검토")).toHaveAttribute("aria-current", "step");
  expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toMatchObject({ fingerprint: result.fingerprint, context: "signed-context", answers: [{ field: "request", answer: "수거 요청" }], use_ai: true });
  request.mockResolvedValue({ title: "공원", body: "현장 확인 요청", text: "제목: 공원" });
  fireEvent.click(screen.getByRole("button", { name: "확인하고 접수처 보기" }));
  fireEvent.click(await screen.findByRole("button", { name: "본문 복사" }));
  expect(screen.getByText("접수처 이동")).toHaveAttribute("aria-current", "step");
  await waitFor(() => expect(copied).toHaveBeenCalledWith("현장 확인 요청"));
  expect(JSON.parse(request.mock.calls[2][1]!.body as string).source_mode).toBe("assistant");
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 확인" }));
  expect(screen.getByText("초안 검토")).toHaveAttribute("aria-current", "step");
});

it("현재 질문만 건너뛰고 다음 질문을 보여 주며 생략한 내용은 답으로 보내지 않는다", async () => {
  request.mockResolvedValueOnce(question).mockResolvedValueOnce({ ...question, question: { field: "observed_on", text: "언제 확인했나요?" } });
  render(<IssueDraftAssistant postId={7} sourceVersion={0} available={false} />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  fireEvent.change(await screen.findByLabelText("어떤 조치를 원하나요?"), { target: { value: "확인하지 않은 내용" } });
  fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
  expect(await screen.findByLabelText("언제 확인했나요?")).toHaveValue("");
  expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toMatchObject({ skipped_fields: ["request"], answers: [] });
  expect(JSON.parse(request.mock.calls[1][1]!.body as string)).not.toHaveProperty("draft_now");
  fireEvent.change(screen.getByLabelText("언제 확인했나요?"), { target: { value: "오늘 오전" } });
  fireEvent.click(screen.getByRole("button", { name: "계속" }));
  await screen.findByLabelText("제출 본문");
  expect(JSON.parse(request.mock.calls[2][1]!.body as string)).toMatchObject({ skipped_fields: ["request"], answers: [{ field: "observed_on", answer: "오늘 오전" }] });
  expect(screen.queryByText("답변·다시 작성")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "처음부터 다시 작성" }));
  fireEvent.click(screen.getByRole("button", { name: "다시 시작" }));
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(4));
  expect(JSON.parse(request.mock.calls[3][1]!.body as string)).toMatchObject({ skipped_fields: [], answers: [] });
});

it("서버 오류가 나도 답변을 보존하고 원문이 바뀌면 재작성을 요구한다", async () => {
  request.mockResolvedValueOnce(question).mockRejectedValueOnce(new Error("원문이 바뀌었습니다."));
  const view = render(<IssueDraftAssistant postId={7} sourceVersion={0} available={false} />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  fireEvent.change(await screen.findByLabelText("어떤 조치를 원하나요?"), { target: { value: "수거 요청" } });
  fireEvent.click(screen.getByRole("button", { name: "계속" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("원문이 바뀌었습니다");
  expect(screen.getByLabelText("어떤 조치를 원하나요?")).toHaveValue("수거 요청");
  view.rerender(<IssueDraftAssistant postId={7} sourceVersion={1} available={false} />);
  expect(screen.getByRole("button", { name: "계속" })).toBeDisabled();
});

it("동일한 원문으로 다시 시작해도 이전 편집본이 남지 않는다", async () => {
  render(<IssueDraftAssistant postId={7} sourceVersion={0} available={false} />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  await screen.findByLabelText("제출 본문");
  fireEvent.click(screen.getByRole("button", { name: "내용 수정" }));
  fireEvent.change(screen.getByLabelText("제출 본문"), { target: { value: "수정한 내용" } });
  fireEvent.click(screen.getByRole("button", { name: "처음부터 다시 작성" }));
  expect(screen.getByLabelText("제출 본문")).toHaveValue("수정한 내용");
  fireEvent.click(screen.getByRole("button", { name: "다시 시작" }));
  expect(screen.getByRole("button", { name: "제출 초안 만들기" })).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  await waitFor(() => expect(screen.getByLabelText("제출 본문")).toHaveValue("현장 확인 요청"));
  expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toMatchObject({ fingerprint: null, answers: [] });
});

it("접수처에서 재시작하면 이전 답변을 지우고 최신 원문으로 다시 질문한다", async () => {
  request.mockResolvedValueOnce(question);
  const view = render(<IssueDraftAssistant postId={7} sourceVersion={0} available />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  fireEvent.change(await screen.findByLabelText("어떤 조치를 원하나요?"), { target: { value: "수거 요청" } });
  fireEvent.click(screen.getByRole("button", { name: "계속" }));
  await screen.findByLabelText("제출 본문");
  fireEvent.click(screen.getByRole("button", { name: "확인하고 접수처 보기" }));
  await screen.findByRole("button", { name: "본문 복사" });
  view.rerender(<IssueDraftAssistant postId={7} sourceVersion={1} available />);
  fireEvent.click(screen.getByRole("button", { name: "처음부터 다시 작성" }));
  expect(screen.getByRole("group", { name: "초안 다시 시작 확인" })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "다시 시작" }));
  expect(screen.getByRole("heading", { name: "내 의견을 용인시에 전달하기" })).toHaveFocus();
  expect(screen.queryByRole("button", { name: "본문 복사" })).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(3);
  request.mockResolvedValueOnce(question);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  expect(await screen.findByLabelText("어떤 조치를 원하나요?")).toHaveValue("");
  expect(JSON.parse(request.mock.calls[3][1]!.body as string)).toMatchObject({ fingerprint: null, answers: [], kind: "auto" });
});
