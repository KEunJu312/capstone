import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import CertificationReview from "../admin/certifications/page";
import ActivityCertificationForm from "../components/ActivityCertificationForm";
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
