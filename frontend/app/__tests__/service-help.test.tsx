import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ServiceHelp from "../components/ServiceHelp";
import { serviceHelp } from "../lib/service-help";
import { accountRequest } from "../lib/api";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
beforeEach(() => request.mockReset());

it.each([[844, 0], [330, 80], [240, 0], [390, 32]])("키보드/회전 시 보이는 영역 %s 높이와 %s 위치를 반영하고 해제한다", (height, offsetTop) => {
  const previous = window.visualViewport;
  const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
  const remove = jest.spyOn(viewport, "removeEventListener");
  Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
  try {
    const { unmount } = render(<ServiceHelp />);
    fireEvent.click(screen.getByRole("button", { name: "이용 안내 열기" }));
    const dialog = screen.getByRole("dialog");
    expect(screen.getByLabelText("이용 방법 물어보기")).not.toHaveFocus();
    act(() => { viewport.height = height; viewport.offsetTop = offsetTop; viewport.dispatchEvent(new Event("resize")); viewport.dispatchEvent(new Event("scroll")); });
    expect(dialog.style.getPropertyValue("--help-viewport-height")).toBe(`${height}px`);
    expect(dialog.style.getPropertyValue("--help-viewport-top")).toBe(`${offsetTop}px`);
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
    expect(remove).toHaveBeenCalledWith("scroll", expect.any(Function));
    unmount();
  } finally { Object.defineProperty(window, "visualViewport", { configurable: true, value: previous }); }
});

it.each(["", "   ", "가".repeat(501)])("빈 질문과 500자 초과는 요청하지 않는다 (%s)", question => {
  render(<ServiceHelp />); fireEvent.click(screen.getByRole("button", {name:"이용 안내 열기"}));
  fireEvent.change(screen.getByLabelText("이용 방법 물어보기"), {target:{value:question}});
  fireEvent.submit(screen.getByLabelText("이용 방법 물어보기").closest("form")!);
  expect(request).not.toHaveBeenCalled();
});

it("500자 질문과 HTML처럼 보이는 답변을 일반 텍스트로 표시한다", async () => {
  const question = "가".repeat(500), answer = '<img src=x onerror="alert(1)">';
  request.mockResolvedValueOnce({answer, links:[]});
  render(<ServiceHelp />); fireEvent.click(screen.getByRole("button", {name:"이용 안내 열기"}));
  fireEvent.change(screen.getByLabelText("이용 방법 물어보기"), {target:{value:question}});
  fireEvent.click(screen.getByRole("button", {name:"보내기"}));
  expect(await screen.findByText(answer)).toBeVisible();
  expect(document.querySelector('[onerror]')).toBeNull();
  expect(JSON.parse(request.mock.calls[0][1]!.body as string).question).toHaveLength(500);
});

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
    expect(screen.getByText(topic.summary)).toBeVisible();
    expect(screen.getAllByRole("link", { name: "자세한 안내 보기 →" }).at(-1)).toHaveAttribute("href", topic.href);
    fireEvent.click(screen.getByRole("button", { name: "자주 묻는 질문" }));
  }
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("link", { name: "자세한 안내 보기 →" }).at(-1)!);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("닫으면 초점을 돌려주고 대화는 유지하며 새 대화에서만 비운다", () => {
  render(<ServiceHelp />);
  const trigger = screen.getByRole("button", { name: "이용 안내 열기" });
  trigger.focus(); fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: serviceHelp[0].title }));
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(trigger).toHaveFocus();
  expect(document.documentElement.style.overflow).not.toBe("hidden");
  fireEvent.click(trigger);
  expect(screen.getByText(serviceHelp[0].summary)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "새 대화" }));
  expect(screen.queryByRole("link", { name: "자세한 안내 보기 →" })).not.toBeInTheDocument();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { bubbles: true, cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("실패한 질문 재시도는 같은 대화를 갱신하고 추천 질문은 앞선 맥락을 보낸다", async () => {
  request.mockRejectedValueOnce(new Error("일시적인 오류"));
  render(<ServiceHelp />); fireEvent.click(screen.getByRole("button", {name:"이용 안내 열기"}));
  fireEvent.change(screen.getByLabelText("이용 방법 물어보기"), {target:{value:"미션 어떻게 해요?"}});
  fireEvent.keyDown(screen.getByLabelText("이용 방법 물어보기"), {key:"Enter"});
  await screen.findByRole("alert");
  request.mockResolvedValueOnce({answer:"당일 인증합니다.", links:[], suggestions:["반려되면요?"]});
  fireEvent.click(screen.getByRole("button", {name:"다시 시도"}));
  await screen.findByText("당일 인증합니다.");
  expect(screen.getAllByText("미션 어떻게 해요?")).toHaveLength(1);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  request.mockResolvedValueOnce({answer:"오늘 진행 중이면 다시 제출할 수 있습니다.",links:[]});
  fireEvent.click(screen.getByRole("button", {name:"반려되면요?"}));
  await screen.findByText("오늘 진행 중이면 다시 제출할 수 있습니다.");
  expect(JSON.parse(request.mock.calls[2][1]!.body as string)).toEqual({question:"반려되면요?",history:["미션 어떻게 해요?"]});
});

it("짧은 후속 답변에 직전 안내의 검증된 항목을 전달하고 새 대화에서 지운다", async () => {
  request.mockResolvedValue({answer:"어떤 인증인가요?",links:[],context:{guides:[],clarify:"verification"}});
  render(<ServiceHelp />);fireEvent.click(screen.getByRole('button',{name:'이용 안내 열기'}));
  const input=screen.getByLabelText('이용 방법 물어보기');
  fireEvent.change(input,{target:{value:'반려됐어요'}});fireEvent.keyDown(input,{key:'Enter'});
  await screen.findByText('어떤 인증인가요?');
  fireEvent.change(input,{target:{value:'사진이요'}});fireEvent.keyDown(input,{key:'Enter'});
  await waitFor(()=>expect(request).toHaveBeenCalledTimes(2));
  expect(JSON.parse(request.mock.calls[1][1]!.body as string).context).toEqual({guides:[],clarify:'verification'});
  fireEvent.click(screen.getByRole('button',{name:'새 대화'}));
  fireEvent.change(input,{target:{value:'탈퇴 방법'}});fireEvent.keyDown(input,{key:'Enter'});
  await waitFor(()=>expect(request).toHaveBeenCalledTimes(3));
  expect(JSON.parse(request.mock.calls[2][1]!.body as string)).toEqual({question:'탈퇴 방법',history:[]});
});

it("한글 조합 중 Enter와 Shift Enter는 전송하지 않고 새 대화는 대기 요청을 취소한다", async () => {
  request.mockImplementationOnce(() => new Promise(() => {}));
  render(<ServiceHelp />); fireEvent.click(screen.getByRole("button", {name:"이용 안내 열기"}));
  const input = screen.getByLabelText("이용 방법 물어보기");
  fireEvent.change(input, {target:{value:"생활 의견"}});
  fireEvent.keyDown(input, {key:"Enter",isComposing:true});
  fireEvent.keyDown(input, {key:"Enter",shiftKey:true});
  expect(request).not.toHaveBeenCalled();
  fireEvent.keyDown(input, {key:"Enter"});
  expect(screen.getByText(/답변을 확인하고 있어요/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", {name:"새 대화"}));
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(screen.queryByText(/답변을 확인하고 있어요/)).not.toBeInTheDocument();
  expect(input).toHaveValue("");
});
