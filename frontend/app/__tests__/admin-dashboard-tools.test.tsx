import { fireEvent, screen, waitFor } from "@testing-library/react";
import AdminDashboardPage from "../admin/page";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";
jest.mock("next/navigation",()=>({useRouter:jest.fn(),usePathname:jest.fn(),useSearchParams:jest.fn()}));
beforeEach(()=>{jest.clearAllMocks();localStorage.clear();setUserToken();configureNavigation('/admin');});
afterEach(()=>jest.restoreAllMocks());
it('활동 운영자는 관리자 메인에서 맡은 메뉴만 보고 다른 관리 API를 호출하지 않는다',async()=>{
 const request=jest.spyOn(globalThis,'fetch').mockImplementation(async()=>jsonResponse({is_admin:false,permissions:['missions.manage','activities.manage']}));
 renderWithToast(<AdminDashboardPage/>);
 expect(await screen.findByRole('link',{name:/활동 인증 심사/})).toHaveAttribute('href','/admin/certifications');
 expect(screen.getByRole('heading',{name:'관리자 통합 대시보드'}).querySelector('img')).toBeNull();
 expect(screen.getByRole('heading',{name:'관리자 통합 대시보드'}).querySelector('svg')).not.toBeNull();
 expect(screen.getByRole('link',{name:/데일리 미션 심사/})).toHaveAttribute('href','/admin/missions');
 expect(screen.queryByRole('link',{name:/회원 정보/})).not.toBeInTheDocument();
 expect(request.mock.calls.every(([url])=>String(url).endsWith('/users/me'))).toBe(true);
});
it('관리자 메인으로 옮긴 권한·수집·뉴스 집계 기능과 오류 후 재시도를 보존한다',async()=>{
 let fail=true;
 const request=jest.spyOn(globalThis,'fetch').mockImplementation(async(input,init)=>{
  const path=new URL(String(input)).pathname;
  if(path==='/users/me')return jsonResponse({is_admin:true});
  if(path==='/posts/admin/stats')return jsonResponse({stats:{total_posts:1},recent_issues:[]});
  if(path==='/admin/roles')return jsonResponse({items:[{id:8,nickname:'시험 운영자',role:'RESIDENT'}],total:1,roles:{RESIDENT:[],COORDINATOR:[]}});
  if(path==='/admin/operations'){if(fail)return jsonResponse({message:'수집 상태 오류'},503);return jsonResponse({jobs:[],metrics:[]});}
  if(path.startsWith('/admin/news/analytics'))return jsonResponse({items:[],total:0});
  return jsonResponse(init?.method==='PUT'||init?.method==='POST'?{}:[]);
 });
 renderWithToast(<AdminDashboardPage/>);
 expect(await screen.findByRole('alert')).toHaveTextContent('수집 상태 오류');
 expect(await screen.findByRole('heading',{name:'지역 뉴스 반응 집계'})).toBeVisible();
 fail=false;fireEvent.click(screen.getByRole('button',{name:'운영 상태 새로고침'}));
 expect(await screen.findByRole('heading',{name:'수집 작업과 API 상태'})).toBeVisible();
 fireEvent.change(screen.getByRole('combobox',{name:'역할'}),{target:{value:'COORDINATOR'}});
 fireEvent.click(screen.getByRole('button',{name:'권한 저장'}));
 await waitFor(()=>expect(request.mock.calls.some(([url,init])=>String(url).endsWith('/admin/roles/8')&&init?.body===JSON.stringify({role:'COORDINATOR'}))).toBe(true));
 await waitFor(()=>expect(screen.getByRole('button',{name:'뉴스 수집 요청'})).not.toBeDisabled());
 fireEvent.click(screen.getByRole('button',{name:'뉴스 수집 요청'}));
 await waitFor(()=>expect(request.mock.calls.some(([url,init])=>String(url).endsWith('/admin/operations/jobs/NEWS')&&init?.method==='POST')).toBe(true));
 expect(screen.queryByRole('heading',{name:'내 운영 도구'})).not.toBeInTheDocument();
});
