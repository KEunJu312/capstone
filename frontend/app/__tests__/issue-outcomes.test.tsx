import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IssueOutcomes from "../components/IssueOutcomes";
import { accountRequest } from "../lib/api";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
beforeEach(() => jest.clearAllMocks());

it("결과 전후 관찰을 저장하고 상위 상태를 새로 고친다", async () => {
  request.mockImplementation(async (_, options) => options?.method ? { id: 1 } : { can_edit: true, total: 0, items: [] });
  const changed = jest.fn();
  render(<IssueOutcomes postId={4} onChange={changed} />);
  fireEvent.click(await screen.findByRole("button", { name: "활동 결과 남기기" }));
  for (const [label, value] of [["수행한 조치", "정리 활동"], ["조치 전 관찰", "쓰레기 존재"], ["조치 후 관찰", "통행 가능"], ["결과 확인일", "2026-01-02"]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "결과 기록 저장" }));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  const body = JSON.parse(String(request.mock.calls.find(([, options]) => options?.method === "POST")![1]!.body));
  expect(body).toMatchObject({ before: "쓰레기 존재", after: "통행 가능", observed_on: "2026-01-02", next_check_on: null });
});

it("다른 참여자가 재발을 기록하며 실패해도 입력을 보존한다", async () => {
  request.mockImplementation(async (_, options) => {
    if (options?.method) throw new Error("가장 최근 활동 결과를 불러와 재확인해 주세요.");
    return { can_edit: false, total: 1, items: [{ id: 8, result: "IMPROVED", action: "정리", before: "전", after: "후", observed_on: "2026-01-02", next_check_on: null, can_check: true, checks: [] }] };
  });
  render(<IssueOutcomes postId={4} />);
  fireEvent.click(await screen.findByRole("button", { name: "현장 재확인 남기기" }));
  fireEvent.change(screen.getByLabelText("재확인 결과"), { target: { value: "RECURRED" } });
  fireEvent.change(screen.getByLabelText("재확인 내용"), { target: { value: "같은 곳에 다시 쌓임" } });
  fireEvent.change(screen.getByLabelText("재확인 날짜"), { target: { value: "2026-01-03" } });
  fireEvent.click(screen.getByRole("button", { name: "재확인 저장" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("가장 최근");
  expect(screen.getByLabelText("재확인 내용")).toHaveValue("같은 곳에 다시 쌓임");
});
