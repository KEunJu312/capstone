import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import NewsBoard from "../components/NewsBoard";
import CommentThread from "../components/CommentThread";
import { accountRequest } from "../lib/api";
import { renderWithToast } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
const article = { id:1, title:"용인시 문화 안내", description:"요약", link:"https://example.test/1", source:"example.test", published_at:"2026-11-03T00:00:00Z", region:"용인시", like_count:0,  comment_count:0, reaction:null };
const comment = { id:1, content:"산책길이 좋아요", author_nickname:"이웃", created_at:"2026-11-03T00:00:00", parent_id:null, reply_to:null, deleted:false, is_owner:false, can_delete:false };
const page = { items:[comment], current_page:1, total_pages:1, total:1, page_size:6 };
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); window.history.replaceState(null,"","/"); });

it("뉴스 검색어와 지역을 함께 전달하고 빈 검색 결과와 수집 지연을 구분한다", async () => {
  request.mockResolvedValue({items:[],edition_date:"2026-11-09",delayed:false});
  const {rerender} = renderWithToast(<NewsBoard region={{district:"수지구"}} search="공원 & 산책" />);
  expect(await screen.findByText("검색 결과가 없습니다. 다른 검색어로 찾아보세요.")).toBeInTheDocument();
  const path = request.mock.calls[0][0];
  const params = new URL(path, 'https://example.test').searchParams;
  expect(params.get('district')).toBe('수지구');
  expect(params.get('search')).toBe('공원 & 산책');
  expect(screen.queryByText('뉴스 수집이 지연되고 있습니다.')).not.toBeInTheDocument();
  rerender(<NewsBoard region="all" />);
  expect(await screen.findByText('최근 24시간 내 수집된 뉴스가 없습니다.')).toBeInTheDocument();
  expect(request).toHaveBeenLastCalledWith('/news/board',expect.anything());
});

it("검색 전 응답이 늦게 도착해도 최신 검색 결과를 덮지 않는다", async () => {
  let finish!: (data: unknown) => void;
  request.mockImplementation(async path => path.includes('search=') ? {items:[],edition_date:'2026-11-09',delayed:false} : new Promise(resolve=>{finish=resolve;}));
  const {rerender} = renderWithToast(<NewsBoard region="all" />);
  await waitFor(()=>expect(finish).toBeDefined());
  rerender(<NewsBoard region="all" search="없는 뉴스" />);
  expect(await screen.findByText('검색 결과가 없습니다. 다른 검색어로 찾아보세요.')).toBeInTheDocument();
  await act(async()=>{finish({items:[article],edition_date:'2026-11-09',delayed:false});});
  expect(screen.queryByRole('button',{name:/용인시 문화 안내/})).not.toBeInTheDocument();
});

it("선택 지역을 조회하고 뉴스에는 스크랩이나 글쓰기를 표시하지 않는다", async () => {
  request.mockResolvedValue({items:[article],edition_date:"2026-11-03",delayed:false});
  renderWithToast(<NewsBoard region={{district:"수지구"}} />);
  expect(await screen.findByRole("button",{name:/용인시 문화 안내/})).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith(`/news/board?district=${encodeURIComponent("수지구")}`, expect.anything());
  expect(screen.queryByText("글쓰기")).not.toBeInTheDocument();
  expect(screen.queryByText("스크랩")).not.toBeInTheDocument();
  expect(screen.getByText("매일 오전 8시(한국 시간)에 뉴스가 새로고침됩니다.")).toBeInTheDocument();
});

it("좋아요는 목록 재조회 없이 반영·취소되고 요약과 싫어요가 중복 표시되지 않는다", async () => {
  localStorage.setItem("token","session");
  request.mockImplementation(async (path, options) => {
    if (path.includes('comment-page')) return {...page,items:[],total:0};
    if (path.includes('/reaction')) return options?.method === 'DELETE' ? {} : {reaction:'LIKE',like_count:1};
    return {items:[article],edition_date:"2026-11-03",delayed:false};
  });
  renderWithToast(<NewsBoard region="all" />);
  fireEvent.click(await screen.findByRole("button",{name:/용인시 문화 안내/}));
  expect(screen.getAllByText('요약')).toHaveLength(1);
  expect(screen.queryByRole('button',{name:/싫어요/})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"좋아요 0"}));
  expect(screen.getByRole("button",{name:"좋아요 1"})).toHaveAttribute('aria-pressed','true');
  await waitFor(() => expect(screen.getByRole("button",{name:"좋아요 1"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"좋아요 1"}));
  await waitFor(() => expect(screen.getByRole("button",{name:"좋아요 0"})).toBeEnabled());
  expect(request.mock.calls.filter(([path]) => path === '/news/board')).toHaveLength(1);
});

it("좋아요 저장 실패 시 즉시 반영한 숫자를 원복한다", async () => {
  localStorage.setItem('token','session');
  request.mockImplementation(async path => {
    if (path.includes('/reaction')) throw new Error('저장 실패');
    if (path.includes('comment-page')) return page;
    return {items:[article],edition_date:'2026-11-03',delayed:false};
  });
  renderWithToast(<NewsBoard region="all" />);
  fireEvent.click(await screen.findByRole('button',{name:/용인시 문화 안내/}));
  fireEvent.click(screen.getByRole('button',{name:'좋아요 0'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('저장 실패');
  expect(screen.getByRole('button',{name:'좋아요 0'})).toHaveAttribute('aria-pressed','false');
});

it("선택 댓글 아래 답글 입력에 닉네임을 표시하고 부모 번호만 전달한다", async () => {
  localStorage.setItem("token","session"); const created={...comment,id:2,parent_id:1,reply_to:'이웃',content:'저도 함께해요'};
  request.mockImplementation(async (path, options) => options?.method === 'POST' ? created : path.includes('focus_id=2') ? {...page,items:[comment,created],total:2} : page);
  renderWithToast(<CommentThread id={9} />);
  const replyButton = await screen.findByRole('button',{name:'이웃 댓글에 답글 달기'});
  const mainField = screen.getByLabelText('댓글 내용');
  fireEvent.change(mainField,{target:{value:'아직 작성 중인 댓글'}});
  fireEvent.click(replyButton);
  expect(screen.getByLabelText('댓글 내용')).toBe(mainField);
  expect(mainField).toHaveValue('아직 작성 중인 댓글');
  expect(screen.getByText('@이웃')).toHaveClass('comment-mention');
  const field = screen.getByLabelText('답글 내용'); expect(field).toHaveFocus();
  fireEvent.change(field,{target:{value:'저도 함께해요'}});
  fireEvent.click(screen.getByRole('button',{name:'답글 등록'}));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/posts/9/comments',expect.objectContaining({method:'POST',body:JSON.stringify({content:'저도 함께해요',parent_id:1,is_anonymous:false})})));
  expect(await screen.findByText('저도 함께해요')).toBeInTheDocument();
  expect(mainField).toHaveValue('아직 작성 중인 댓글');
  expect(screen.queryByLabelText('답글 내용')).not.toBeInTheDocument();
  expect(request.mock.calls.filter(([path]) => path.includes('comment-page'))).toHaveLength(2);
  expect(screen.queryByText(/한 페이지에/)).not.toBeInTheDocument();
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

it.each(['posts','news','volunteers'] as const)('%s에서 첫 댓글 답글을 정확한 부모 아래 표시하고 다른 답글 초안을 섞지 않는다',async kind=>{
  localStorage.setItem('token','session');
  const first={...comment,id:11,author_nickname:'첫 이웃',content:'첫 댓글'},second={...comment,id:22,author_nickname:'둘째 이웃',content:'둘째 댓글'};
  const created={...comment,id:33,parent_id:11,reply_to:'첫 이웃',content:'첫 댓글의 답글'};
  request.mockImplementation(async(path,options)=>options?.method==='POST'?created:{...page,total:3,items:path.includes('focus_id=33')?[first,created,second]:[first,second]});
  renderWithToast(<CommentThread kind={kind} id={9}/>);
  fireEvent.click(await screen.findByRole('button',{name:'둘째 이웃 댓글에 답글 달기'}));
  fireEvent.change(screen.getByLabelText('답글 내용'),{target:{value:'둘째의 임시 글'}});
  fireEvent.click(screen.getByRole('button',{name:'첫 이웃 댓글에 답글 달기'}));
  expect(screen.getByLabelText('답글 내용')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('답글 내용'),{target:{value:'첫 댓글의 답글'}});
  fireEvent.click(screen.getByRole('button',{name:'답글 등록'}));
  await waitFor(()=>expect(request).toHaveBeenCalledWith(`/${kind}/9/comments`,expect.objectContaining({body:JSON.stringify({content:'첫 댓글의 답글',parent_id:11,is_anonymous:false})})));
  await screen.findByText('첫 댓글의 답글');
  const rows=screen.getAllByRole('article');expect(rows[0]).toHaveTextContent('첫 댓글');expect(rows[1]).toHaveTextContent('첫 댓글의 답글');expect(rows[2]).toHaveTextContent('둘째 댓글');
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

it("댓글 페이지 응답을 기다리는 동안 기존 목록과 프로필을 유지한다", async () => {
  localStorage.setItem('token','session'); let finish!: (value: unknown) => void;
  request.mockImplementation(async path => path.endsWith('page=2') ? new Promise(resolve => {finish=resolve;}) : {
    ...page,total:7,total_pages:2,items:[{...comment,author_profile_image_url:'/uploads/profile_'+'a'.repeat(32)+'.jpg'}]
  });
  renderWithToast(<CommentThread id={9} />);
  const row = await screen.findByRole('button',{name:'이웃 댓글에 답글 달기'});
  const photo = screen.getByRole('img',{name:'프로필 사진'});
  expect(photo).toHaveAttribute('src',expect.stringContaining('/uploads/profile_'));
  fireEvent.click(screen.getByRole('button',{name:'댓글 2페이지'}));
  expect(row).toBeInTheDocument(); expect(photo).toBeInTheDocument();
  await act(async () => {finish({...page,current_page:2,total:7,total_pages:2,items:[{...comment,id:7,content:'다음 페이지'}]});});
  expect(screen.getByText('다음 페이지')).toBeInTheDocument();
  expect(screen.queryByRole('img',{name:'프로필 사진'})).not.toBeInTheDocument();
  expect(screen.getByRole('group',{name:'댓글 작성자'}).querySelector('.ui-icon-brand')).toHaveAttribute('aria-hidden', 'true');
});

it("답글을 작성 중이어도 기본 댓글은 독립적으로 등록된다", async () => {
  localStorage.setItem('token','session');
  request.mockImplementation(async (path, options) => options?.method === 'POST' ? {...comment,id:2,content:'기본 댓글'} : page);
  renderWithToast(<CommentThread id={9} />);
  fireEvent.click(await screen.findByRole('button',{name:'이웃 댓글에 답글 달기'}));
  fireEvent.change(screen.getByLabelText('답글 내용'),{target:{value:'아직 작성 중인 답글'}});
  fireEvent.change(screen.getByLabelText('댓글 내용'),{target:{value:'기본 댓글'}});
  fireEvent.click(screen.getByRole('button',{name:'댓글 등록'}));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/posts/9/comments',expect.objectContaining({method:'POST',body:JSON.stringify({content:'기본 댓글',parent_id:null,is_anonymous:false})})));
  await waitFor(() => expect(screen.getByLabelText('댓글 내용')).toHaveValue(''));
  expect(screen.getByLabelText('답글 내용')).toHaveValue('아직 작성 중인 답글');
});
