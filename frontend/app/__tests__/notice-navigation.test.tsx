import {fireEvent,screen} from '@testing-library/react';
import NoticesPage from '../support/notices/page';
import {accountRequest} from '../lib/api';
import {configureNavigation,renderWithToast} from '../testUtils';
jest.mock('next/navigation',()=>({useRouter:jest.fn(),usePathname:jest.fn(),useSearchParams:jest.fn()}));
jest.mock('../lib/api',()=>({accountRequest:jest.fn()}));

it('공지 목록에는 제목만 표시하고 클릭하면 상세 본문을 표시한다',async()=>{
 configureNavigation();
 jest.mocked(accountRequest).mockResolvedValue([{id:1,title:'모여용 안내',content:'용인시 공식 서비스가 아닙니다.',pinned:true,created_at:'2026-11-02T00:00:00Z',updated_at:'2026-11-02T00:00:00Z'}]);
 renderWithToast(<NoticesPage/>);
 const row=await screen.findByRole('button',{name:'모여용 안내'});
 expect(screen.queryByText('용인시 공식 서비스가 아닙니다.')).not.toBeInTheDocument();
 expect(screen.queryByText('중요 공지')).not.toBeInTheDocument();
 fireEvent.click(row);
 expect(screen.getByRole('heading',{name:'모여용 안내'})).toBeInTheDocument();
 expect(screen.getByText('용인시 공식 서비스가 아닙니다.')).toBeInTheDocument();
});
