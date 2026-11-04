import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import MessagesPage from "../messages/page";
import MessageButton from "../components/MessageButton";
import MessageComposer from "../components/MessageComposer";
import CommentThread from "../components/CommentThread";
import { accountRequest } from "../lib/api";
import { configureNavigation, renderWithToast } from "../testUtils";

jest.mock("next/navigation", () => ({useRouter:jest.fn(), usePathname:jest.fn(), useSearchParams:jest.fn()}));
jest.mock("../lib/api", () => ({accountRequest:jest.fn()}));
const request = jest.mocked(accountRequest);
const target = {type:"post" as const, id:7, name:"익명 주민"};
const message = {id:9, sender_name:"익명 주민", recipient_name:"동네 이웃", content:"함께 이야기해요.", incoming:true,
  is_anonymous:true, is_read:false, reply_anonymous:false, created_at:"2026-11-03T01:00:00"};
const mailbox = {items:[message], total:1, current_page:1, total_pages:1};
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); localStorage.setItem("token","session"); configureNavigation("/messages"); });

it("작성자 옆에서 제목 없이 익명 쪽지를 보내고 작성자 ID를 전달하지 않는다", async () => {
  request.mockResolvedValue(message);
  renderWithToast(<MessageButton target={target} />);
  fireEvent.click(screen.getByRole("button",{name:"익명 주민에게 쪽지"}));
  expect(screen.queryByLabelText("제목")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("쪽지 내용"),{target:{value:"  반가워요.  "}});
  fireEvent.click(screen.getByLabelText("익명으로 보내기"));
  fireEvent.click(screen.getByRole("button",{name:"보내기",exact:true}));
  await screen.findByText("쪽지를 보냈습니다.");
  const body = JSON.parse(request.mock.calls[0][1]!.body as string);
  expect(body).toEqual({target_type:"post",target_id:7,content:"반가워요.",is_anonymous:true,request_key:expect.any(String)});
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("전송 실패 시 내용을 유지하며 동일 요청 재시도는 같은 키를 사용한다", async () => {
  request.mockRejectedValueOnce(new Error("연결 실패")).mockResolvedValueOnce(message);
  const sent = jest.fn();
  renderWithToast(<MessageComposer target={target} onClose={jest.fn()} onSent={sent} />);
  expect(screen.getByRole("button",{name:"보내기",exact:true})).toBeDisabled();
  fireEvent.change(screen.getByLabelText("쪽지 내용"),{target:{value:"안녕하세요"}});
  fireEvent.click(screen.getByRole("button",{name:"보내기",exact:true}));
  expect(await screen.findByRole("alert")).toHaveTextContent("연결 실패");
  expect(screen.getByLabelText("쪽지 내용")).toHaveValue("안녕하세요");
  fireEvent.click(screen.getByRole("button",{name:"보내기",exact:true}));
  await waitFor(()=>expect(sent).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][1]!.body).toBe(request.mock.calls[1][1]!.body);
});

it("받은 쪽지를 열면 읽음 처리하고 익명 상대에게 답장한다", async () => {
  const router = configureNavigation("/messages","message=9");
  request.mockImplementation(async path => path.startsWith("/messages?") ? mailbox : path.endsWith("/read") ? {...message,is_read:true} : message);
  renderWithToast(<MessagesPage />);
  expect(await screen.findByRole("dialog",{name:"받은 쪽지"})).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("/messages/9/read",expect.objectContaining({method:"PATCH"}));
  fireEvent.click(screen.getByRole("button",{name:"답장",exact:true}));
  fireEvent.change(screen.getByLabelText("쪽지 내용"),{target:{value:"네, 좋아요"}});
  fireEvent.click(screen.getByRole("button",{name:"보내기",exact:true}));
  await waitFor(()=>expect(request).toHaveBeenCalledWith("/messages",expect.objectContaining({body:expect.stringContaining('"target_type":"message"')})));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(router.replace).toHaveBeenCalledWith("/messages?box=received&page=1");
  expect(await screen.findByText("답장을 보냈습니다.")).toBeInTheDocument();
});

it("읽음 저장 실패에도 상세·답장을 열고 재시도로 읽음만 복구한다", async () => {
  configureNavigation("/messages", "message=9");
  let failed = true;
  request.mockImplementation(async path => {
    if (path.startsWith("/messages?")) return mailbox;
    if (path.endsWith("/read")) { if (failed) throw new Error("503"); return {...message, is_read:true}; }
    return message;
  });
  renderWithToast(<MessagesPage />);
  await screen.findByText("쪽지는 열었지만 읽음 상태를 저장하지 못했습니다.");
  const dialog = screen.getByRole("dialog", {name:"받은 쪽지"});
  expect(within(dialog).getByText(message.content)).toBeInTheDocument();
  expect(within(dialog).getByRole("button", {name:"답장"})).toBeInTheDocument();
  expect(screen.getByText("안 읽음")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"읽음 상태 다시 저장"}));
  await screen.findByRole("alert");
  failed = false;
  fireEvent.click(screen.getByRole("button", {name:"읽음 상태 다시 저장"}));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(screen.queryByText("안 읽음")).not.toBeInTheDocument();
  expect(screen.getByRole("dialog", {name:"받은 쪽지"})).toBeInTheDocument();
});

it("읽음 저장 지연 중에도 상세를 열고 닫은 뒤 늦은 응답으로 다시 열지 않는다", async () => {
  configureNavigation("/messages", "message=9");
  let finish!: (value: unknown) => void;
  request.mockImplementation(path => path.endsWith("/read") ? new Promise(resolve => {finish=resolve;}) : Promise.resolve(path.startsWith("/messages?") ? mailbox : message));
  renderWithToast(<MessagesPage />);
  await screen.findByRole("dialog", {name:"받은 쪽지"});
  fireEvent.click(screen.getByRole("button", {name:"닫기"}));
  await act(async () => finish({...message,is_read:true}));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("답장 실패는 내용을 유지하고 재전송 성공 시 상세까지 닫는다", async () => {
  configureNavigation("/messages", "message=9");
  let failed = true;
  request.mockImplementation(async (path, options) => {
    if (options?.method === "POST" && failed) throw new Error("전송 연결 실패");
    return path.startsWith("/messages?") ? mailbox : {...message, is_read:true};
  });
  renderWithToast(<MessagesPage />);
  fireEvent.click(await screen.findByRole("button", {name:"답장"}));
  fireEvent.change(screen.getByLabelText("쪽지 내용"), {target:{value:"재전송할 답장"}});
  fireEvent.click(screen.getByRole("button", {name:"보내기", exact:true}));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("쪽지 내용")).toHaveValue("재전송할 답장");
  failed = false;
  fireEvent.click(screen.getByRole("button", {name:"보내기", exact:true}));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  const posts = request.mock.calls.filter(([, options]) => options?.method === "POST");
  expect(posts).toHaveLength(2);
  expect(posts[0][1]?.body).toBe(posts[1][1]?.body);
});

it("답장 연속 제출은 한 번만 보내고 취소는 기존 상세로 돌아간다", async () => {
  configureNavigation("/messages", "message=9");
  let finish!: (value: unknown) => void;
  request.mockImplementation((path, options) => options?.method === "POST" ? new Promise(resolve => {finish=resolve;}) : Promise.resolve(path.startsWith("/messages?") ? mailbox : {...message, is_read:true}));
  renderWithToast(<MessagesPage />);
  fireEvent.click(await screen.findByRole("button", {name:"답장"}));
  fireEvent.click(screen.getByRole("button", {name:"취소"}));
  expect(screen.getByRole("dialog", {name:"받은 쪽지"})).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"답장"}));
  fireEvent.change(screen.getByLabelText("쪽지 내용"), {target:{value:"한 번만 보내는 답장"}});
  const form = screen.getByLabelText("쪽지 내용").closest("form")!;
  fireEvent.submit(form); fireEvent.submit(form);
  expect(request.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1);
  await act(async () => finish(message));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("익명 글 작성자에게 온 쪽지의 답장은 익명 기본값을 유지한다", async () => {
  configureNavigation("/messages","message=9");
  request.mockResolvedValue({...message,reply_anonymous:true});
  request.mockImplementation(async path => path.startsWith("/messages?") ? mailbox : {...message,reply_anonymous:true});
  renderWithToast(<MessagesPage />);
  fireEvent.click(await screen.findByRole("button",{name:"답장",exact:true}));
  expect(screen.getByLabelText("익명으로 보내기")).toBeChecked();
});

it("보낸 쪽지는 별도 조회하며 발신자가 읽음 상태를 변경하지 않는다", async () => {
  configureNavigation("/messages","box=sent&message=9");
  const sent = {...message,incoming:false};
  request.mockImplementation(async path => path.startsWith("/messages?") ? {...mailbox,items:[sent]} : sent);
  renderWithToast(<MessagesPage />);
  await screen.findByRole("dialog",{name:"보낸 쪽지"});
  expect(request).toHaveBeenCalledWith("/messages?box=sent&page=1",expect.anything());
  expect(request.mock.calls.some(([path])=>path.endsWith("/read"))).toBe(false);
  expect(screen.queryByRole("button",{name:"답장",exact:true})).not.toBeInTheDocument();
});

it("로그인하지 않은 쪽지함 접근은 로그인으로 이동한다", async () => {
  localStorage.clear(); const router = configureNavigation("/messages");
  renderWithToast(<MessagesPage />);
  await waitFor(()=>expect(router.replace).toHaveBeenCalledWith("/login"));
  expect(request).not.toHaveBeenCalled();
});

it("받은 쪽지와 보낸 쪽지 탭, 페이지는 각 목록 URL로 이동한다", async () => {
  const router = configureNavigation("/messages");
  request.mockResolvedValue({...mailbox,total:23,total_pages:2});
  renderWithToast(<MessagesPage />);
  fireEvent.click(await screen.findByRole("button",{name:"다음",exact:true}));
  expect(router.push).toHaveBeenCalledWith("/messages?box=received&page=2");
  fireEvent.click(screen.getByRole("button",{name:"보낸 쪽지",exact:true}));
  expect(router.push).toHaveBeenCalledWith("/messages?box=sent&page=1");
});

it("로그아웃 후 늦게 도착한 쪽지 응답이 이전 계정 내용을 표시하지 않는다", async () => {
  let finish!: (value: unknown) => void;
  request.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  renderWithToast(<MessagesPage />);
  await waitFor(()=>expect(finish).toBeDefined());
  act(()=>{localStorage.clear(); window.dispatchEvent(new Event("auth-changed"));});
  await act(async()=>finish(mailbox));
  expect(screen.queryByText(message.content)).not.toBeInTheDocument();
});

it.each(["posts","news","volunteers"] as const)("%s 댓글·답글의 타인 작성자에게만 쪽지 버튼이 표시된다", async kind => {
  const base = {content:"댓글",author_nickname:"이웃",created_at:"2026-11-03",parent_id:null,deleted:false,is_owner:false,can_delete:false};
  request.mockResolvedValue({items:[{...base,id:1},{...base,id:2,parent_id:1},{...base,id:3,is_owner:true},{...base,id:4,deleted:true}],total:4,total_pages:1,current_page:1});
  renderWithToast(<CommentThread kind={kind} id={7} />);
  expect(await screen.findAllByRole("button",{name:"이웃에게 쪽지"})).toHaveLength(2);
});
