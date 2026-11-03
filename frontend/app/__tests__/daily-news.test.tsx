import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import NewsBoard from "../components/NewsBoard";
import CommentThread from "../components/CommentThread";
import { accountRequest } from "../lib/api";
import { renderWithToast } from "../testUtils";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const article = { id:1, title:"용인시 문화 안내", description:"요약", link:"https://example.test/1", source:"example.test", published_at:"2026-11-03T00:00:00Z", region:"용인시", like_count:0, dislike_count:0, comment_count:0, reaction:null };
const comment = { id:1, content:"산책길이 좋아요", author_nickname:"이웃", created_at:"2026-11-03T00:00:00", parent_id:null, reply_to:null, deleted:false, is_owner:false, can_delete:false };
const page = { items:[comment], current_page:1, total_pages:1, total:1, page_size:6 };
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); window.history.replaceState(null,"","/"); });

it("선택 지역을 조회하고 뉴스에는 스크랩이나 글쓰기를 표시하지 않는다", async () => {
  request.mockResolvedValue({items:[article],edition_date:"2026-11-03",delayed:false});
  renderWithToast(<NewsBoard region={{district:"수지구"}} />);
  expect(await screen.findByRole("button",{name:/용인시 문화 안내/})).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith(`/news/board?district=${encodeURIComponent("수지구")}`, expect.anything());
  expect(screen.queryByText("게시물 작성")).not.toBeInTheDocument();
  expect(screen.queryByText("스크랩")).not.toBeInTheDocument();
  expect(screen.getByText(/갱신이 완료되면 이전 뉴스와 댓글은 사라져요/)).toBeInTheDocument();
});

it("좋아요와 싫어요를 교체하고 같은 반응을 취소한다", async () => {
  localStorage.setItem("token","session"); let reaction: string | null = null;
  request.mockImplementation(async (path, options) => {
    if (path.includes('comment-page')) return {...page,items:[],total:0};
    if (path.includes('/reaction')) { reaction = options?.method === 'DELETE' ? null : JSON.parse(String(options?.body)).reaction; return {reaction}; }
    return {items:[{...article,reaction}],edition_date:"2026-11-03",delayed:false};
  });
  renderWithToast(<NewsBoard region="all" />);
  fireEvent.click(await screen.findByRole("button",{name:/용인시 문화 안내/}));
  fireEvent.click(screen.getByRole("button",{name:"좋아요 0",exact:true}));
  await waitFor(() => expect(screen.getByRole("button",{name:"좋아요 0",exact:true})).toHaveAttribute('aria-pressed','true'));
  fireEvent.click(screen.getByRole("button",{name:"싫어요 0",exact:true}));
  await waitFor(() => expect(screen.getByRole("button",{name:"싫어요 0",exact:true})).toHaveAttribute('aria-pressed','true'));
  expect(screen.getByRole("button",{name:"좋아요 0",exact:true})).toHaveAttribute('aria-pressed','false');
  fireEvent.click(screen.getByRole("button",{name:"싫어요 0",exact:true}));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/news/1/reaction',{method:'DELETE'}));
});

it("선택 댓글 아래 답글 입력에 닉네임을 표시하고 부모 번호만 전달한다", async () => {
  localStorage.setItem("token","session"); request.mockResolvedValue(page);
  renderWithToast(<CommentThread id={9} />);
  fireEvent.click(await screen.findByRole('button',{name:'이웃 댓글에 답글 달기'}));
  expect(screen.getByText('@이웃')).toHaveClass('comment-mention');
  const field = screen.getByLabelText('답글 내용'); expect(field).toHaveFocus();
  fireEvent.change(field,{target:{value:'저도 함께해요'}});
  fireEvent.click(screen.getByRole('button',{name:'답글 등록'}));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/posts/9/comments',expect.objectContaining({method:'POST',body:JSON.stringify({content:'저도 함께해요',parent_id:1,is_anonymous:false})})));
});

it("댓글 페이지만 갱신하고 답글에는 추가 답글 버튼을 표시하지 않는다", async () => {
  localStorage.setItem('token','session');
  request.mockImplementation(async path => path.endsWith('page=2') ? {...page,current_page:2,total_pages:2,total:7,items:[{...comment,id:7,parent_id:1,reply_to:'이웃',content:'마지막 답글'}]} : {...page,total_pages:2,total:7});
  renderWithToast(<><h1>변하지 않는 본문</h1><CommentThread id={9} /></>);
  fireEvent.click(await screen.findByRole('button',{name:'댓글 2페이지'}));
  expect(await screen.findByText('마지막 답글')).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'변하지 않는 본문'})).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'이웃 댓글에 답글 달기'})).not.toBeInTheDocument();
  expect(request.mock.calls.every(([path]) => path.includes('/comment-page?page='))).toBe(true);
});

it("로그아웃 뒤 도착한 이전 계정의 댓글 응답을 버린다", async () => {
  localStorage.setItem('token','old'); let finish!: (data: unknown) => void;
  request.mockImplementation(async () => localStorage.getItem('token') ? new Promise(resolve => {finish=resolve;}) : {...page,items:[],total:0});
  renderWithToast(<CommentThread id={9} />);
  await waitFor(() => expect(finish).toBeDefined());
  act(() => {localStorage.clear();window.dispatchEvent(new Event('auth-changed'));});
  await act(async () => {finish(page);});
  expect(screen.queryByText('산책길이 좋아요')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('댓글 내용')).not.toBeInTheDocument();
});
