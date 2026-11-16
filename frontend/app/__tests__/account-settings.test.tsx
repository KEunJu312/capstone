import { fireEvent, screen, within, waitFor } from "@testing-library/react";
import AccountSettings from "../components/AccountSettings";
import { accountRequest } from "../lib/api";
import { configureNavigation, renderWithToast } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
it.each(["NAVER"])("%s에서 제공한 이메일은 별도 이메일 인증을 요구하지 않는다", async provider => {
  renderWithToast(<AccountSettings info={{ email: "social@example.test", email_from_social: true, login_provider: provider }} onUpdate={jest.fn()} onLogout={jest.fn()} />);
  expect(await screen.findByText("소셜 계정에서 제공한 이메일")).toBeInTheDocument();
  expect(screen.getByText("social@example.test")).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "이메일 인증" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "소셜 이메일 연결하기" })).not.toBeInTheDocument();
});
it.each(["NAVER"])("%s 이메일이 없으면 해당 제공자의 추가 동의로 안내한다", async provider => {
  renderWithToast(<AccountSettings info={{ email: null, login_provider: provider }} onUpdate={jest.fn()} onLogout={jest.fn()} />);
  expect(await screen.findByRole("link", { name: "소셜 이메일 연결하기" })).toHaveAttribute("href", `${process.env.NEXT_PUBLIC_API_URL}/auth/${provider.toLowerCase()}/login?email_consent=true`);
  expect(screen.getByText("소셜 계정의 이메일 제공 동의를 확인해 주세요.")).toBeInTheDocument();
});
it("저장된 본인인증 상태는 계정 관리에서 완료로 표시한다", async () => {
  renderWithToast(<AccountSettings info={{ email: "resident@example.test", phone_verified_at: "2026-11-02T00:00:00Z", phone_number: "01000000000" }} onUpdate={jest.fn()} onLogout={jest.fn()} />);
  expect(await screen.findByText("본인인증 완료")).toBeInTheDocument();
  expect(screen.getByText("010-0000-0000")).toBeInTheDocument();
});
beforeEach(() => { jest.clearAllMocks(); configureNavigation(); request.mockImplementation(async path => path === "/account/verification-options" ? { phone_enabled: false } : { challenge_id: "fake", message: "인증번호를 발송했습니다." }); });
it("관리자는 이메일·본인·거주 인증 절차 없이 면제 안내를 표시한다", async () => {
  renderWithToast(<AccountSettings info={{ email: "admin@example.test", is_admin: true, login_provider: "LOCAL" }} onUpdate={jest.fn()} onLogout={jest.fn()} />);
  await screen.findAllByText("관리자 인증 면제");
  expect(screen.queryByRole("button", { name: "인증번호 받기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "휴대폰 본인확인" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "거주 지역 인증" })).toBeInTheDocument();
  expect(screen.getByText("관리자는 이메일·본인확인·거주 지역 인증 없이 이용할 수 있습니다.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "현재 위치로 인증" })).not.toBeInTheDocument();
});
it("발송 안내와 발송 실패는 이메일 인증 영역 안에 표시한다", async () => {
  renderWithToast(<AccountSettings info={{ email: "resident@example.test", login_provider: "LOCAL" }} onUpdate={jest.fn()} onLogout={jest.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "인증번호 받기" }));
  const group = screen.getByRole("group", { name: "이메일 인증" });
  expect(await within(group).findByText("인증번호를 발송했습니다.")).toHaveAttribute("role", "status");
  request.mockRejectedValueOnce(new Error("발송 실패"));
  fireEvent.click(screen.getByRole("button", { name: "인증번호 받기" }));
  expect(await within(group).findByRole("alert")).toHaveTextContent("발송 실패");
  expect(within(group).queryByText("인증번호를 발송했습니다.")).not.toBeInTheDocument();
});

it('관리자는 활동 지역을 변경하고 새 토큰과 계정 정보를 반영한다',async()=>{
  const update=jest.fn();
  request.mockImplementation(async path=>path==='/account/admin-region'?{message:'수지구로 변경했습니다.',access_token:'new-region-token'}:{phone_enabled:false});
  renderWithToast(<AccountSettings info={{email:'admin@example.test',is_admin:true,region_name:'경기도 용인시 기흥구'}} onUpdate={update} onLogout={jest.fn()}/>);
  fireEvent.change(screen.getByRole('combobox',{name:'활동 지역'}),{target:{value:'수지구'}});
  fireEvent.click(screen.getByRole('button',{name:'활동 지역 변경'}));
  await screen.findByText('수지구로 변경했습니다.');
  expect(request).toHaveBeenCalledWith('/account/admin-region',expect.objectContaining({method:'PUT',body:JSON.stringify({district:'수지구'})}));
  expect(localStorage.getItem('token')).toBe('new-region-token');
  expect(update).toHaveBeenCalled();
});

it('일반 사용자에게 관리자 지역 선택을 표시하지 않는다',async()=>{
  renderWithToast(<AccountSettings info={{email:'resident@example.test',is_admin:false}} onUpdate={jest.fn()} onLogout={jest.fn()}/>);
  expect(screen.queryByRole('combobox',{name:'활동 지역'})).not.toBeInTheDocument();
});

it('이메일 없는 소셜 계정은 인증 후 이메일을 등록하고 제출자 정보를 갱신한다', async () => {
  const update = jest.fn();
  renderWithToast(<AccountSettings info={{ email: null, login_provider: 'KAKAO' }} onUpdate={update} onLogout={jest.fn()} />);
  expect(screen.queryByRole('link', { name: '소셜 이메일 연결하기' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('등록할 이메일'), { target: { value: 'social@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: '인증번호 받기' }));
  fireEvent.change(await screen.findByLabelText('인증번호 (5분 이내)'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: '이메일 인증하기' }));
  await screen.findByRole('button', { name: '인증번호 받기' });
  expect(request).toHaveBeenCalledWith('/account/email-registration/request', expect.objectContaining({ body: JSON.stringify({ email: 'social@example.test' }) }));
  expect(request).toHaveBeenCalledWith('/account/email-registration/confirm', expect.objectContaining({ body: JSON.stringify({ challenge_id: 'fake', code: '123456', email: 'social@example.test' }) }));
  await waitFor(() => expect(update).toHaveBeenCalled());
});
