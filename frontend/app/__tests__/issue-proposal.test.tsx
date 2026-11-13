import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IssueProposal from "../components/IssueProposal";
import { accountRequest } from "../lib/api";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const draft = { fingerprint: "a".repeat(64), submission: { title: "공원", body: "현장 확인 요청", request_is_default: false } };
beforeEach(() => { request.mockReset(); request.mockResolvedValue(draft); });

it("다른 주민도 공동 계획 입력 없이 공개 자료의 제출 초안을 준비한다", async () => {
  render(<IssueProposal postId={1} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  expect(await screen.findByLabelText("제출 본문")).toHaveValue(draft.submission.body);
  expect(request).toHaveBeenCalledWith("/posts/1/workspace/proposal");
  expect(screen.queryByText(/공동 검토·실행 계획/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "확인하고 접수처 보기" }));
  expect(await screen.findByRole("button", { name: "본문 복사" })).toBeEnabled();
});

it("문제 정보가 없으면 생성을 막고 작성자가 보충할 항목을 안내한다", () => {
  render(<IssueProposal postId={1} enabled={false} />);
  expect(screen.getByRole("button", { name: "제출 초안 만들기" })).toBeDisabled();
  expect(screen.getByText(/장소와 확인 날짜/)).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});

it("재생성 취소와 서버 실패 시 편집본을 보존하고 확인 후에만 교체한다", async () => {
  render(<IssueProposal postId={1} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  await screen.findByLabelText("제출 본문");
  fireEvent.click(screen.getByRole("button", { name: "내용 수정" }));
  fireEvent.change(screen.getByLabelText("제출 본문"), { target: { value: "주민이 편집한 내용" } });
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 만들기" }));
  fireEvent.click(screen.getByRole("button", { name: "계속 작성" }));
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("제출 본문")).toHaveValue("주민이 편집한 내용");
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 만들기" }));
  request.mockRejectedValueOnce(new Error("접근할 수 없습니다."));
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 불러오기" }));
  await screen.findByText("접근할 수 없습니다.");
  expect(screen.getByLabelText("제출 본문")).toHaveValue("주민이 편집한 내용");
  fireEvent.click(screen.getByRole("button", { name: "초안 다시 불러오기" }));
  await waitFor(() => expect(screen.getByLabelText("제출 본문")).toHaveValue(draft.submission.body));
});

it("원문 변경 시 이전 초안의 내보내기를 차단한다", async () => {
  const view = render(<IssueProposal postId={1} enabled sourceVersion={0} />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  await screen.findByLabelText("제출 본문");
  view.rerender(<IssueProposal postId={1} enabled sourceVersion={1} />);
  expect(screen.getByRole("button", { name: "확인하고 접수처 보기" })).toBeDisabled();
});

it("초안이 빠진 응답을 성공으로 처리하지 않는다", async () => {
  request.mockResolvedValue({ fingerprint: draft.fingerprint });
  render(<IssueProposal postId={1} enabled />);
  fireEvent.click(screen.getByRole("button", { name: "제출 초안 만들기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("제출 초안을 불러오지 못했습니다");
});
