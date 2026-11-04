import {act,fireEvent,screen,waitFor} from '@testing-library/react';
import ContactPage from '../support/contact/page';
import AdminSupportPage from '../admin/support/page';
import {accountRequest} from '../lib/api';
import {configureNavigation,renderWithToast,setUserToken} from '../testUtils';
jest.mock('next/navigation',()=>({useRouter:jest.fn(),usePathname:jest.fn(),useSearchParams:jest.fn()}));
jest.mock('../lib/api',()=>({accountRequest:jest.fn()}));

const ticket={id:7,title:'확인할 문의',content:'문의 내용',category:'BUG',status:'OPEN',unread:false,created_at:'2026-11-04T00:00:00Z',updated_at:'2026-11-04T00:00:00Z'};
const request=jest.mocked(accountRequest);
beforeEach(()=>{request.mockReset();localStorage.clear();setUserToken();configureNavigation();window.history.replaceState({},'', '/');});
function form(){
 fireEvent.change(screen.getByLabelText('문의 분류'),{target:{value:'BUG'}});
 fireEvent.change(screen.getByLabelText('제목'),{target:{value:ticket.title}});
 fireEvent.change(screen.getByLabelText('자세한 내용'),{target:{value:ticket.content}});
 fireEvent.click(screen.getByRole('button',{name:'문의 접수하기'}));
}

it.each([true,false])('주민 목록 조회 실패를 빈 결과와 구분하고 재시도한다: 결과 있음 %s',async(hasRows)=>{
 request.mockRejectedValueOnce(new Error('조회 실패')).mockResolvedValueOnce(hasRows?[ticket]:[]);
 renderWithToast(<ContactPage/>);fireEvent.click(screen.getByRole('button',{name:/문의 내역/}));
 expect(await screen.findByRole('alert')).toHaveTextContent('문의 목록을 불러오지 못했습니다.');
 expect(screen.queryByText('아직 등록한 문의가 없습니다.')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));
 expect(await screen.findByText(hasRows?ticket.title:'아직 등록한 문의가 없습니다.')).toBeVisible();
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('주민 목록을 기다리는 중에는 빈 상태를 표시하지 않는다',async()=>{
 let resolve!:(rows:unknown)=>void;request.mockReturnValue(new Promise(done=>{resolve=done;}));
 renderWithToast(<ContactPage/>);fireEvent.click(screen.getByRole('button',{name:/문의 내역/}));
 expect(screen.getByRole('status')).toHaveTextContent('불러오는 중');
 expect(screen.queryByText('아직 등록한 문의가 없습니다.')).not.toBeInTheDocument();
 await act(async()=>resolve([]));expect(screen.getByText('아직 등록한 문의가 없습니다.')).toBeVisible();
});

it('반복 네트워크 실패에도 재시도와 입력 내용을 유지한다',async()=>{
 request.mockRejectedValue(new Error('네트워크 실패'));renderWithToast(<ContactPage/>);
 fireEvent.change(screen.getByLabelText('제목'),{target:{value:'작성 중'}});
 await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));
 await waitFor(()=>expect(request).toHaveBeenCalledTimes(2));
 await waitFor(()=>expect(screen.getByRole('button',{name:'다시 불러오기'})).toBeEnabled());
 expect(screen.getByLabelText('제목')).toHaveValue('작성 중');
});

it('접수 성공 이후 목록 조회가 실패해도 저장 응답으로 완료 상세를 표시한다',async()=>{
 let reads=0;request.mockImplementation(async(path,options)=>{
  if(options?.method==='POST')return ticket;
  if(path==='/support/tickets'&&++reads===1)return [];
  throw new Error('목록 조회 실패');
 });
 renderWithToast(<ContactPage/>);await waitFor(()=>expect(request).toHaveBeenCalledTimes(1));form();
 expect(await screen.findByRole('heading',{name:ticket.title})).toBeVisible();
 expect(await screen.findByRole('alert')).toHaveTextContent('목록 조회 실패');
 expect(screen.getByText('문의가 접수되었습니다. 관리자가 확인한 뒤 이곳에서 답변을 확인할 수 있습니다.')).toBeVisible();
 expect(screen.queryByRole('button',{name:'문의 접수하기'})).not.toBeInTheDocument();
 expect(request.mock.calls.filter(([,options])=>options?.method==='POST')).toHaveLength(1);
 expect(request.mock.calls.some(([path])=>path==='/support/tickets/7')).toBe(false);
 request.mockResolvedValue([ticket]);fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));
 await waitFor(()=>expect(screen.queryByRole('alert')).not.toBeInTheDocument());
 fireEvent.click(screen.getByRole('button',{name:'이전'}));expect(screen.getByText(ticket.title)).toBeVisible();
});

it('접수 자체가 실패하면 분류·제목·본문을 보존하고 완료를 표시하지 않는다',async()=>{
 request.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('등록 실패'));
 renderWithToast(<ContactPage/>);await waitFor(()=>expect(request).toHaveBeenCalledTimes(1));form();
 expect(await screen.findByRole('alert')).toHaveTextContent('등록 실패');
 expect(screen.getByLabelText('문의 분류')).toHaveValue('BUG');expect(screen.getByLabelText('제목')).toHaveValue(ticket.title);
 expect(screen.getByLabelText('자세한 내용')).toHaveValue(ticket.content);
 expect(screen.queryByText('접수 완료')).not.toBeInTheDocument();
});

it('정상 접수 후 목록으로 돌아가 상세와 답변을 다시 확인한다',async()=>{
 let created=false;request.mockImplementation(async(path,options)=>{
  if(options?.method==='POST'){created=true;return ticket;}
  if(path==='/support/tickets/7')return {...ticket,status:'ANSWERED',replies:[{id:1,content:'관리자 확인 답변',created_at:ticket.created_at}]};
  return created?[ticket]:[];
 });
 renderWithToast(<ContactPage/>);await waitFor(()=>expect(request).toHaveBeenCalledTimes(1));form();
 await screen.findByRole('heading',{name:ticket.title});fireEvent.click(screen.getByRole('button',{name:'이전'}));
 fireEvent.click(await screen.findByRole('button',{name:/확인할 문의/}));expect(await screen.findByText('관리자 확인 답변')).toBeVisible();
});

it('비로그인 사용자는 문의를 조회하지 않고 로그인으로 이동한다',()=>{
 localStorage.clear();const router=configureNavigation();renderWithToast(<ContactPage/>);
 expect(router.replace).toHaveBeenCalledWith('/login');expect(request).not.toHaveBeenCalled();
});

it.each([true,false])('관리자 목록 실패 중에는 빈 결과와 0건을 숨기고 복구한다: 결과 있음 %s',async(hasRows)=>{
 let failed=true;request.mockImplementation(async path=>{
  if(path==='/users/me')return {is_admin:true};
  if(path==='/support/admin/tickets'){if(failed)throw new Error('관리자 조회 실패');return hasRows?[ticket]:[];}
  return [];
 });
 renderWithToast(<AdminSupportPage/>);expect(await screen.findByRole('alert')).toHaveTextContent('관리자 조회 실패');
 expect(screen.queryByText('접수된 문의가 없습니다.')).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'고객센터 문의',exact:true})).toBeVisible();
 failed=false;fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));
 expect(await screen.findByText(hasRows?ticket.title:'접수된 문의가 없습니다.')).toBeVisible();
 expect(screen.getByRole('button',{name:`고객센터 문의 (${hasRows?1:0})`})).toBeVisible();
});

it('관리자 권한 확인 후 목록 로딩 중에는 빈 결과와 0건을 표시하지 않는다',async()=>{
 let resolve!:(rows:unknown)=>void;request.mockImplementation(path=>{
  if(path==='/users/me')return Promise.resolve({is_admin:true});
  if(path==='/support/admin/tickets')return new Promise(done=>{resolve=done;});
  return Promise.resolve([]);
 });
 renderWithToast(<AdminSupportPage/>);expect(await screen.findByText('문의 내역을 불러오는 중입니다...')).toBeVisible();
 expect(screen.queryByText('접수된 문의가 없습니다.')).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'고객센터 문의',exact:true})).toBeVisible();
 await act(async()=>resolve([]));expect(await screen.findByText('접수된 문의가 없습니다.')).toBeVisible();
});

it('공지 전용 운영자는 문의 API와 문의 탭에 접근하지 않는다',async()=>{
 request.mockImplementation(async path=>path==='/users/me'?{permissions:['notices.manage']}:[]);
 renderWithToast(<AdminSupportPage/>);expect(await screen.findByRole('heading',{name:'공지사항 등록'})).toBeVisible();
 expect(screen.queryByRole('button',{name:/고객센터 문의/})).not.toBeInTheDocument();
 expect(request.mock.calls.some(([path])=>path==='/support/admin/tickets')).toBe(false);
});

it('권한이 없는 주민은 관리자 목록을 읽지 않고 이동한다',async()=>{
 const router=configureNavigation();request.mockResolvedValue({is_admin:false,permissions:[]});
 renderWithToast(<AdminSupportPage/>);await waitFor(()=>expect(router.replace).toHaveBeenCalledWith('/'));
 expect(request).toHaveBeenCalledTimes(1);
});
