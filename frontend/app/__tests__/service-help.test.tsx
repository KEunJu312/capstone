import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ServiceHelp from "../components/ServiceHelp";
import { serviceHelp } from "../lib/service-help";
import { accountRequest } from "../lib/api";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
beforeEach(() => request.mockReset());

it("질문에 답하고 후속 맥락을 보내며 실패하면 입력과 기존 안내를 유지한다", async () => {
  request.mockResolvedValueOnce({ answer: "반려 후 7일 안에 보완합니다.", links: [{title:"보고서 안내",href:"/support/notices/activity-certification"}] });
  render(<ServiceHelp />); fireEvent.click(screen.getByRole("button", { name: "이용 안내 열기" }));
  expect(screen.queryByText("항목을 선택하면 이용 순서와 공지사항을 안내합니다.")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("이용 방법 물어보기"), {target:{value:"보고서 반려받았어요"}});
  fireEvent.click(screen.getByRole("button", {name:"보내기"}));
  expect(await screen.findByText("반려 후 7일 안에 보완합니다.")).toBeVisible();
  expect(screen.getByLabelText("이용 방법 물어보기")).toHaveValue("");
  request.mockRejectedValueOnce(new Error("잠시 후 다시 시도해 주세요."));
  fireEvent.change(screen.getByLabelText("이용 방법 물어보기"), {target:{value:"언제까지인가요?"}});
  fireEvent.click(screen.getByRole("button", {name:"보내기"}));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("이용 방법 물어보기")).toHaveValue("언제까지인가요?");
  expect(screen.getByText("반려 후 7일 안에 보완합니다.")).toBeVisible();
  expect(JSON.parse(request.mock.calls[1][1]!.body as string).history).toEqual(["보고서 반려받았어요"]);
});

it("중복 요청을 막고 닫은 대화의 늦은 응답은 새 창에 표시하지 않는다", async () => {
  let resolve!: (value: unknown) => void;
  request.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  render(<ServiceHelp />); fireEvent.click(screen.getByRole("button", {name:"이용 안내 열기"}));
  fireEvent.change(screen.getByLabelText("이용 방법 물어보기"), {target:{value:"뉴스"}});
  fireEvent.click(screen.getByRole("button", {name:"보내기"}));
  expect(screen.getByRole("button", {name:"확인 중"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button", {name:"닫기"}));
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  fireEvent.click(screen.getByRole("button", {name:"이용 안내 열기"}));
  resolve({answer:"오래된 응답",links:[]});
  await waitFor(() => expect(screen.queryByText("오래된 응답")).not.toBeInTheDocument());
  expect(screen.getByLabelText("이용 방법 물어보기")).toHaveValue("");
});

it("비로그인 상태에서도 항목을 선택하고 해당 공지로 이동할 수 있다", () => {
  render(<ServiceHelp />);
  const trigger = screen.getByRole("button", { name: "이용 안내 열기" });
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  for (const topic of serviceHelp) {
    fireEvent.click(screen.getByRole("button", { name: topic.title }));
    expect(screen.getByRole("button", { name: topic.title })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(topic.summary)).toBeVisible();
    expect(screen.getByRole("link", { name: "자세한 안내 보기 →" })).toHaveAttribute("href", topic.href);
  }
  fireEvent.click(screen.getByRole("link", { name: "자세한 안내 보기 →" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("닫으면 선택을 비우고 초점을 돌려주며 새로 열어도 이전 답변이 남지 않는다", () => {
  render(<ServiceHelp />);
  const trigger = screen.getByRole("button", { name: "이용 안내 열기" });
  trigger.focus(); fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: serviceHelp[0].title }));
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(trigger).toHaveFocus();
  expect(document.documentElement.style.overflow).not.toBe("hidden");
  fireEvent.click(trigger);
  expect(screen.queryByRole("link", { name: "자세한 안내 보기 →" })).not.toBeInTheDocument();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { bubbles: true, cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
