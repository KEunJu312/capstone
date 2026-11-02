import { fireEvent, screen, waitFor } from "@testing-library/react";
import SignupPage from "../signup/page";
import IdentityCallback from "../account/identity/callback/page";
import { accountRequest } from "../lib/api";
import { completeIdentity } from "../lib/identity";
import { configureNavigation, renderWithToast } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
beforeEach(() => {
  jest.clearAllMocks(); sessionStorage.clear(); configureNavigation(); window.history.replaceState({}, "", "/signup");
  request.mockImplementation(async path => path === "/account/verification-options" ? {signup_enabled:true} : path === "/regions" ? [{ id:3, name:"경기도 용인시 기흥구" }] : { message:"인증 완료", verified:true, signup_identity_ticket:"server-proof" });
});
function draft() {
  sessionStorage.setItem("signup-draft",JSON.stringify({email:"resident@example.test",emailTicket:"email-proof",nickname:"가입이웃",region:"3",terms:true,privacy:true,expiresAt:Date.now()+600000}));
  sessionStorage.setItem("signup-identity-result",JSON.stringify({ticket:"identity-proof",expiresAt:Date.now()+600000}));
}
it("본인확인 복귀 시 가입 정보를 복원하지만 비밀번호는 보관하지 않는다",async () => {
  draft();renderWithToast(<SignupPage />);
  await screen.findByText("본인확인 완료");
  expect(screen.getByLabelText("가입 이메일")).toHaveValue("resident@example.test");
  expect(screen.getByLabelText("비밀번호",{exact:true})).toHaveValue("");
  expect(sessionStorage.getItem("signup-draft")).not.toContain("password");
  fireEvent.change(screen.getByLabelText("비밀번호",{exact:true}),{target:{value:"Signup-test123!"}});
  fireEvent.change(screen.getByLabelText("비밀번호 확인"),{target:{value:"Signup-test123!"}});
  fireEvent.click(screen.getByRole("button",{name:"가입 완료"}));
  await screen.findByText("가입을 완료했습니다");
  const call=request.mock.calls.find(([path])=>path==="/auth/signup");
  expect(JSON.parse(String(call?.[1]?.body)).identity_ticket).toBe("identity-proof");
  expect(sessionStorage.getItem("signup-draft")).toBeNull();
});
it("가입 이메일을 바꾸면 이전 본인확인 증명도 폐기한다",async () => {
  draft();renderWithToast(<SignupPage />);await screen.findByText("본인확인 완료");
  fireEvent.change(screen.getByLabelText("가입 이메일"),{target:{value:"other@example.test"}});
  expect(screen.getByRole("button",{name:"가입 완료"})).toBeDisabled();
  expect(sessionStorage.getItem("signup-identity-result")).toBeNull();
});
it("가입용 확인은 쿠키와 일회용 증명을 가입 전용 API로 보낸다",async () => {
  await completeIdentity({id:"a".repeat(32),purpose:"SIGNUP",ticket:"single-use-proof"});
  expect(request).toHaveBeenCalledWith("/auth/signup/identity/confirm",expect.objectContaining({credentials:"include",body:JSON.stringify({ticket:"single-use-proof"})}));
});
it("실서비스 인증이 준비되지 않으면 우회 가입 대신 준비 안내를 표시한다",async () => {
  request.mockImplementation(async path => path === "/regions" ? [] : {signup_enabled:false});
  renderWithToast(<SignupPage />);
  await screen.findByText("본인확인 서비스 준비 중으로 현재 신규 가입을 완료할 수 없습니다.");
  expect(screen.getByRole("button",{name:"휴대폰 본인확인"})).toBeDisabled();
  expect(screen.getByRole("button",{name:"가입 완료"})).toBeDisabled();
});
it("가입 본인확인을 취소하면 로그인 계정 설정 대신 가입 화면으로 돌아간다",async () => {
  sessionStorage.setItem("portone-identity",JSON.stringify({id:"a".repeat(32),purpose:"SIGNUP",ticket:"proof"}));
  window.history.replaceState({},"","/account/identity/callback?code=CANCELLED");
  renderWithToast(<IdentityCallback />);
  expect(await screen.findByRole("link",{name:"회원가입으로 돌아가기"})).toHaveAttribute("href","/signup");
  expect(request).not.toHaveBeenCalled();
});

it("저장된 본인확인 복귀는 완료 상태와 계정 정보 링크를 표시한다",async () => {
  const id="a".repeat(32);
  sessionStorage.setItem("portone-identity",JSON.stringify({id,purpose:"LINK"}));
  window.history.replaceState({},"",`/account/identity/callback?identityVerificationId=${id}`);
  request.mockResolvedValue({message:"본인인증을 완료했습니다.",verified:true});
  renderWithToast(<IdentityCallback />);
  expect(await screen.findByRole("heading",{name:"본인인증 완료"})).toBeInTheDocument();
  expect(screen.queryByText(/테스트/)).not.toBeInTheDocument();
  expect(screen.getByRole("link",{name:"계정 정보로 돌아가기"})).toHaveAttribute("href","/mypage?tab=ACCOUNT");
  expect(sessionStorage.getItem("portone-identity")).toBeNull();
});
