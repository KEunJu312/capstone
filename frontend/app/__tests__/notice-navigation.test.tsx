import {act,fireEvent,screen,waitFor} from '@testing-library/react';
import NoticesPage from '../support/notices/page';
import {accountRequest} from '../lib/api';
import {configureNavigation,renderWithToast} from '../testUtils';
jest.mock('next/navigation',()=>({useRouter:jest.fn(),usePathname:jest.fn(),useSearchParams:jest.fn()}));
jest.mock('../lib/api',()=>({accountRequest:jest.fn()}));

beforeEach(()=>{jest.mocked(accountRequest).mockReset();configureNavigation();});

it('공지 목록에는 제목만 표시하고 클릭하면 상세 본문을 표시한다',async()=>{
 jest.mocked(accountRequest).mockResolvedValue([{id:1,title:'모여용 안내',content:'용인시 공식 서비스가 아닙니다.',pinned:true,created_at:'2026-11-02T00:00:00Z',updated_at:'2026-11-02T00:00:00Z'}]);
 renderWithToast(<NoticesPage/>);
 const row=await screen.findByRole('button',{name:'[필독] 모여용 안내'});
 expect(screen.queryByText('용인시 공식 서비스가 아닙니다.')).not.toBeInTheDocument();
 expect(screen.queryByText('중요 공지')).not.toBeInTheDocument();
 fireEvent.click(row);
 expect(screen.getByRole('heading',{name:'[필독] 모여용 안내'})).toBeInTheDocument();
 expect(screen.getByText('용인시 공식 서비스가 아닙니다.')).toBeInTheDocument();
});

it('조회 중에는 공지 없음으로 단정하지 않고 정상 빈 응답 이후에만 표시한다',async()=>{
 let resolve!: (value: unknown) => void;
 jest.mocked(accountRequest).mockReturnValue(new Promise(done=>{resolve=done;}));
 renderWithToast(<NoticesPage/>);
 expect(screen.getByRole('status')).toHaveTextContent('공지를 불러오는 중입니다...');
 expect(screen.queryByText('등록된 공지사항이 없습니다.')).not.toBeInTheDocument();
 await act(async()=>resolve([]));
 expect(await screen.findByRole('link',{name:/\[필독\] 지역 참여/})).toBeVisible();
 expect(screen.queryByRole('status')).not.toBeInTheDocument();
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it.each([true,false])('조회 실패 후 재시도하면 정상 결과를 표시한다: 공지 있음 %s',async(hasNotice)=>{
 const row={id:1,title:'복구된 공지',content:'정상 본문',pinned:false,created_at:'2026-11-04T15:00:00Z',updated_at:'2026-11-04T15:00:00Z'};
 jest.mocked(accountRequest).mockRejectedValueOnce(new Error('서버 오류가 발생했습니다.'))
  .mockResolvedValueOnce(hasNotice?[row]:[]);
 renderWithToast(<NoticesPage/>);
 expect(await screen.findByRole('alert')).toHaveTextContent('서버 오류가 발생했습니다.');
 expect(screen.queryByText('등록된 공지사항이 없습니다.')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));
 if(hasNotice){
  fireEvent.click(await screen.findByRole('button',{name:'복구된 공지'}));
  expect(screen.getByText('정상 본문')).toBeInTheDocument();
 }else expect(await screen.findByRole('link',{name:/\[필독\] 지역 참여/})).toBeVisible();
 await waitFor(()=>expect(screen.queryByRole('alert')).not.toBeInTheDocument());
 expect(accountRequest).toHaveBeenCalledTimes(2);
});

it('반복 네트워크 실패에서도 빈 결과를 숨기고 재시도를 유지한다',async()=>{
 jest.mocked(accountRequest).mockRejectedValue(new Error('서버에 연결하지 못했습니다.'));
 renderWithToast(<NoticesPage/>);
 await screen.findByRole('alert');
 fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));
 expect(await screen.findByRole('alert')).toHaveTextContent('서버에 연결하지 못했습니다.');
 expect(screen.queryByText('등록된 공지사항이 없습니다.')).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'다시 불러오기'})).toBeEnabled();
 expect(accountRequest).toHaveBeenCalledTimes(2);
});
