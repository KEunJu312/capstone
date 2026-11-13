import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IssueSubmissions from "../components/IssueSubmissions";
import { accountRequest } from "../lib/api";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const empty = { can_edit: true, total: 0, items: [] };
beforeEach(() => { jest.resetAllMocks(); request.mockResolvedValue(empty); });

function fillRecord() {
  fireEvent.change(screen.getByLabelText("기관·부서"), {target:{value:"테스트 담당 부서"}});
  fireEvent.change(screen.getByLabelText("확인 날짜"), {target:{value:"2026-01-01"}});
  fireEvent.change(screen.getByLabelText("요약"), {target:{value:"현장 확인을 요청했습니다."}});
}

it("준비 화면으로 돌아가도 기관 접수 기록을 자동으로 만들지 않는다", async () => {
  const prepare = jest.fn();
  render(<IssueSubmissions postId={1} onPrepare={prepare} />);
  fireEvent.click(await screen.findByRole("button", {name:"제출할 내용부터 준비하기"}));
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(request.mock.calls.every(([, options]) => !options?.method)).toBe(true);
});

it("저장 실패 시 입력을 보존하고 다시 저장할 수 있다", async () => {
  render(<IssueSubmissions postId={1} />);
  await screen.findByLabelText("요약"); fillRecord();
  request.mockRejectedValueOnce(new Error("저장 실패"));
  fireEvent.click(screen.getByRole("button", {name:"진행 기록 저장"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("저장 실패");
  expect(screen.getByLabelText("요약")).toHaveValue("현장 확인을 요청했습니다.");
  fireEvent.click(screen.getByRole("button", {name:"진행 기록 저장"}));
  expect(await screen.findByText("모여용에 진행 기록을 저장했습니다.")).toHaveAttribute("role", "status");
  expect(screen.getByLabelText("요약")).toHaveValue("");
});

it("이전 기록 페이지에서 저장하면 최신 기록 페이지로 돌아온다", async () => {
  request.mockResolvedValue({...empty, total:21});
  render(<IssueSubmissions postId={1} />);
  fireEvent.click(await screen.findByRole("button", {name:"다음"}));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/posts/1/workspace/submissions?page=2"));
  fillRecord(); request.mockClear();
  fireEvent.click(screen.getByRole("button", {name:"진행 기록 저장"}));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/posts/1/workspace/submissions?page=1"));
  expect(screen.getByRole("button", {name:"이전"})).toBeDisabled();
});

it("읽기 권한만 있으면 기록 입력을 제공하지 않으며 오류 후 재조회한다", async () => {
  request.mockRejectedValueOnce(new Error("연결 실패")).mockResolvedValue({...empty, can_edit:false});
  render(<IssueSubmissions postId={1} />);
  fireEvent.click(await screen.findByRole("button", {name:"기록 다시 불러오기"}));
  await screen.findByText("아직 접수·답변 기록이 없습니다.");
  expect(screen.queryByRole("button", {name:"진행 기록 저장"})).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
