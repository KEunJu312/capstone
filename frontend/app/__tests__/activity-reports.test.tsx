import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import CertificationReview from "../admin/certifications/page";
import ActivityCertificationForm from "../components/ActivityCertificationForm";
import MyPage from "../mypage/page";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); setUserToken(); configureNavigation(); });
afterEach(() => jest.restoreAllMocks());
const row = { cert_id: 1, volunteer_id: 2, volunteer_title: "심사할 활동", user_id: 4, user_nickname: "테스트 주민", user_email: null, can_view_member: true, is_report: true, revision: 2, content: "수정한 보고서", created_at: "2026-11-16T01:00:00Z" };
it("본문 없는 보고서에 안내 문구를 채워 넣지 않고 첨부만 표시한다", async () => {
 jest.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse([{...row,content:"",image_url:"/uploads/reports/report.pdf"}]));
 renderWithToast(<CertificationReview/>);
 expect(await screen.findByRole("button",{name:"보고서 다운로드 (PDF)"})).toBeVisible();
 expect(screen.queryByText("첨부한 보고서를 확인해 주세요.")).not.toBeInTheDocument();
 expect(screen.queryByRole("link",{name:/데일리 미션|운영 도구/})).not.toBeInTheDocument();
});
it("관리자가 최신 보고서를 보고 회원 정보와 심사 버전을 연결한다", async () => {
 const spy=jest.spyOn(globalThis,"fetch").mockImplementation(async (input,init) => jsonResponse(String(input).includes('/members/')?{id:4,nickname:'테스트 주민',email:null,country:'KR',login_provider:'KAKAO',role:'RESIDENT',total_point:0}:init?.method==='POST'?{message:'완료'}:[row]));
 renderWithToast(<CertificationReview/>);
 expect(await screen.findByText('수정한 보고서')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'회원 정보'}));
 expect(await screen.findByRole('dialog',{name:'회원 상세 정보'})).toHaveTextContent('카카오');
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'닫기'}));
 fireEvent.click(screen.getByRole('button',{name:'승인하기'}));
 fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'확인'}));
 await waitFor(()=>expect(spy.mock.calls.some(([url,init])=>String(url).includes('/approve?revision=2')&&init?.method==='POST')).toBe(true));
});
it.each(['http','network','invalid'])("옮긴 심사 대기열에서 %s 오류 후 재시도가 가능하다", async failure=>{
 let recover=false;
 jest.spyOn(globalThis,'fetch').mockImplementation(async()=>{if(!recover){if(failure==='network')throw Error('offline');return jsonResponse(failure==='invalid'?{}:{message:'목록 오류'},failure==='http'?503:200);}return jsonResponse([]);});
 renderWithToast(<CertificationReview/>);await screen.findByRole('alert');expect(screen.queryByText('대기 중인 내역이 없습니다.')).not.toBeInTheDocument();
 recover=true;fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));expect(await screen.findByText('대기 중인 내역이 없습니다.')).toBeVisible();
});
it("수정 폼은 기존 내용을 유지하고 파일 없이 수정·실패 후 재시도한다",async()=>{
 let recover=false;const saved=jest.fn();
 const spy=jest.spyOn(globalThis,'fetch').mockImplementation(async()=>jsonResponse(recover?{}:{message:'새 수정본이 있습니다.'},recover?200:409));
 renderWithToast(<ActivityCertificationForm volunteerId={2} revision={3} content="기존 내용" onSaved={saved} onCancel={jest.fn()}/>);
 fireEvent.change(screen.getByRole('textbox'),{target:{value:'고친 내용'}});fireEvent.click(screen.getByRole('button',{name:'수정본 제출'}));
 expect(await screen.findByRole('alert')).toHaveTextContent('새 수정본');expect(screen.getByRole('textbox')).toHaveValue('고친 내용');
 const init=spy.mock.calls[0][1]!;expect(init.method).toBe('PUT');expect((init.body as FormData).get('revision')).toBe('3');expect((init.body as FormData).has('file')).toBe(false);
 recover=true;fireEvent.click(screen.getByRole('button',{name:'수정본 제출'}));await waitFor(()=>expect(saved).toHaveBeenCalledTimes(1));
});

it.each(['활동 내용 확인이 어렵습니다.','직접 입력'])('반려 사유 선택 또는 직접 입력을 서버에 전달한다: %s',async choice=>{
 const request=jest.spyOn(globalThis,'fetch').mockImplementation(async(_,init)=>jsonResponse(init?.method==='POST'?{message:'반려 완료'}:[row]));
 renderWithToast(<CertificationReview/>);fireEvent.click(await screen.findByRole('button',{name:'반려하기'}));
 const dialog=await screen.findByRole('dialog',{name:'반려 사유'});
 expect(within(dialog).getByRole('button',{name:'반려 확정'})).toBeDisabled();
 fireEvent.change(within(dialog).getByRole('combobox'),{target:{value:choice}});
 if(choice==='직접 입력')fireEvent.change(within(dialog).getByRole('textbox',{name:'보완할 내용'}),{target:{value:'사진 날짜를 보완해 주세요.'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'반려 확정'}));
 await waitFor(()=>expect(request.mock.calls.some(([url,init])=>init?.method==='POST'&&new URL(String(url)).searchParams.get('reason')===(choice==='직접 입력'?'사진 날짜를 보완해 주세요.':choice))).toBe(true));
});

it.each(['host','participant'])('승인·만료 건은 잠그고 반려 사유와 기한을 보여 준다: %s',async role=>{
 const base={title:'승인된 활동',status:'COMPLETED',activity_type:'OFFICIAL',start_date:'2026-11-01T00:00:00Z',end_date:'2026-11-09T00:00:00Z',cert_revision:2,cert_deadline:'2099-01-01T00:00:00Z',cert_can_submit:false,cert_status:'APPROVED',cert_block_reason:'승인된 보고서는 수정하거나 다시 제출할 수 없습니다.'};
 const entries=[base,{...base,title:'만료된 활동',cert_status:'PENDING',cert_block_reason:'인증 기한이 지났습니다.'},{...base,title:'보완할 활동',cert_status:'REJECTED',cert_can_submit:true,cert_block_reason:null,cert_reject_reason:'활동 사진을 보완해 주세요.'}].map((item,i)=>({...item,id:i+1,application_id:i+1,volunteer_id:i+1}));
 jest.spyOn(globalThis,'fetch').mockImplementation(async input=>{
  const url=String(input);
  if(url.endsWith('/users/me'))return jsonResponse({id:7,nickname:'테스트 관리자',is_admin:true,total_point:0});
  if(url.endsWith(role==='host'?'/hosted-volunteers':'/applications'))return jsonResponse(entries);
  return jsonResponse([]);
 });
 renderWithToast(<MyPage/>);fireEvent.click(await screen.findByRole('button',{name:/나의 봉사/}));
 await screen.findByText('보완할 활동');
 expect(screen.queryByRole('button',{name:'보고서 수정'})).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'보고서 보완'})).toBeVisible();
 expect(screen.getByText('반려 사유: 활동 사진을 보완해 주세요.')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'보고서 보완'}));
 expect(screen.getAllByText('반려 사유: 활동 사진을 보완해 주세요.')).toHaveLength(1);
 expect(screen.queryByRole('link',{name:/활동 인증 심사/})).not.toBeInTheDocument();
});

it("시간 없는 기존 보고서는 보완을 안내하고 승인을 막는다",async()=>{
 jest.spyOn(globalThis,"fetch").mockResolvedValue(jsonResponse([{...row,reward_policy:"TIME_V2"}]));
 renderWithToast(<CertificationReview/>);
 expect(await screen.findByText("참여 시간이 없습니다. 반려 사유에 시간 보완 요청을 남겨 주세요.")).toBeVisible();
 expect(screen.getByRole("button",{name:"승인하기"})).toBeDisabled();
 expect(screen.getByRole("checkbox")).toBeDisabled();
 expect(screen.getByRole("button",{name:"반려하기"})).toBeEnabled();
});
