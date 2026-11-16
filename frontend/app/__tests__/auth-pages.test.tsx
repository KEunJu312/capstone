import { fireEvent, screen, within, waitFor } from "@testing-library/react";
import LoginPage from "../login/page";
import SignupPage from "../signup/page";
import { accountRequest } from "../lib/api";
import { configureNavigation, jsonResponse, renderWithToast } from "../testUtils";
import { readBrowseRegion, saveBrowseRegion } from "../lib/region";

jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
jest.mock("../components/IdentityVerification", () => ({ __esModule: true, default: ({ disabled, onComplete }: { disabled: boolean; onComplete: (data: { verified: boolean; message: string; signup_identity_ticket: string }) => void }) => <button disabled={disabled} onClick={() => onComplete({ verified: true, message: "본인확인 완료", signup_identity_ticket: "mock-identity-ticket" })}>휴대폰 본인확인</button> }));
const request = jest.mocked(accountRequest);

describe("인증 페이지", () => {
  beforeEach(() => {
    localStorage.clear(); sessionStorage.clear(); jest.clearAllMocks(); configureNavigation();
    window.history.replaceState({}, "", "/");
    request.mockImplementation(async path => {
      if (path === "/regions") return [{ id: 3, name: "경기도 용인시 기흥구" }];
      if (path === "/account/verification-options") return { email_enabled: true, phone_enabled: false, signup_enabled: true };
      if (path === "/auth/signup/email/request") return { challenge_id: "a".repeat(32), message: "인증번호를 요청했습니다." };
      if (path === "/auth/signup/email/confirm") return { email_ticket: "verified-ticket", message: "이메일을 확인했습니다." };
      return { id: 1 };
    });
  });

  it.each(["?ticket=test-only-ticket", "#code=test-only-code"])("소셜 세션 교환 %s 성공 후 조회 선택을 초기화한다", async suffix => {
    saveBrowseRegion("all", {district:"수지구"});
    window.history.replaceState({}, "", `/login${suffix}`);
    request.mockResolvedValue({access_token:"browser-session"});
    renderWithToast(<LoginPage />);
    await waitFor(()=>expect(localStorage.getItem("token")).toBe("browser-session"));
    expect(readBrowseRegion({district:"수지구"}).selected).toEqual({district:"수지구"});
  });

  it("소셜 세션 교환 실패 시 기존 조회 선택을 보존한다", async () => {
    saveBrowseRegion("all", {district:"수지구"});
    window.history.replaceState({}, "", "/login#code=test-only-code");
    request.mockRejectedValue(new Error("세션 교환 실패"));
    renderWithToast(<LoginPage />); await screen.findByText("세션 교환 실패");
    expect(readBrowseRegion({district:"수지구"}).selected).toBe("all");
  });

  it("소셜 신규 가입으로 로그인하면 조회 선택을 초기화한다", async () => {
    saveBrowseRegion("all", {district:"수지구"});
    window.history.replaceState({}, "", "/signup?ticket=test-only-ticket");
    request.mockImplementation(async path => path === "/regions" ? [{id:3,name:"경기도 용인시 기흥구"}] : path === "/auth/social/info" ? {provider:"NAVER",nickname:"테스트 주민"} : path === "/auth/social/signup" ? {access_token:"browser-session"} : {signup_enabled:true});
    renderWithToast(<SignupPage />); await screen.findByLabelText("닉네임");
    expect(screen.queryByLabelText("비밀번호",{exact:true})).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("서비스 이용약관 동의")); fireEvent.click(screen.getByLabelText("개인정보 수집·이용 동의"));
    fireEvent.change(screen.getByRole("combobox"),{target:{value:"3"}});
    fireEvent.click(screen.getByRole("button",{name:"휴대폰 본인확인"}));
    fireEvent.click(screen.getByRole("button",{name:"가입 완료"}));
    await screen.findByRole("heading",{name:"가입을 완료했습니다"});
    expect(readBrowseRegion({district:"기흥구"}).selected).toEqual({district:"기흥구"});
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it("로그인 오류를 안내하고 아이디 찾기를 제공한다", async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(jsonResponse({ detail: "이메일 또는 비밀번호가 올바르지 않습니다." }, 400));
    renderWithToast(<LoginPage />);
    fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "resident@example.com" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    expect(await screen.findByText("이메일 또는 비밀번호가 올바르지 않습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "아이디 찾기" })).toHaveAttribute("href", "/account/find-id");
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("이메일 확인과 필수 동의 없이 가입할 수 없다", async () => {
    renderWithToast(<SignupPage />);
    await screen.findByLabelText("가입 이메일");
    expect(screen.getByRole("button", { name: "가입 완료" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("서비스 이용약관 동의"));
    fireEvent.click(screen.getByLabelText("개인정보 수집·이용 동의"));
    expect(screen.getByRole("button", { name: "가입 완료" })).toBeDisabled();
    expect(request.mock.calls.some(([path]) => path === "/auth/signup")).toBe(false);
  });

  it("이메일 입력 시 인증 요청을 허용하고 발송 오류를 화면에 표시한다", async () => {
    request.mockImplementation(async path => {
      if (path === "/regions") return [{ id: 3, name: "경기도 용인시 기흥구" }];
      if (path === "/auth/signup/email/request") throw new Error("인증 메일을 보내지 못했습니다.");
      return { email_enabled: false };
    });
    renderWithToast(<SignupPage />);
    fireEvent.change(await screen.findByLabelText("가입 이메일"), { target: { value: "resident@gmail.com" } });
    fireEvent.click(screen.getByLabelText("서비스 이용약관 동의"));
    fireEvent.click(screen.getByLabelText("개인정보 수집·이용 동의"));
    expect(screen.getByRole("button", { name: "인증번호 받기" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "인증번호 받기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("인증 메일을 보내지 못했습니다.");
    expect(screen.queryByLabelText("이메일 인증번호")).not.toBeInTheDocument();
  });

  it("이메일 확인 권한과 약관 버전을 포함해 가입한다", async () => {
    renderWithToast(<SignupPage />);
    await screen.findByLabelText("가입 이메일");
    fireEvent.click(screen.getByLabelText("서비스 이용약관 동의"));
    fireEvent.click(screen.getByLabelText("개인정보 수집·이용 동의"));
    fireEvent.change(screen.getByLabelText("가입 이메일"), { target: { value: "resident@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "인증번호 받기" }));
    expect(await within(screen.getByRole("region", { name: "이메일 확인" })).findByText("인증번호를 요청했습니다.")).toHaveAttribute("role", "status");
    fireEvent.change(await screen.findByLabelText("이메일 인증번호"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "이메일 확인" }));
    await screen.findByRole("button", { name: "이메일 확인 완료" });
    expect(screen.getByRole("button", { name: "가입 완료" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "휴대폰 본인확인" }));
    fireEvent.change(screen.getByLabelText("비밀번호", { exact: true }), { target: { value: "Signup-test123!" } });
    fireEvent.change(screen.getByLabelText("비밀번호 확인"), { target: { value: "Signup-test123!" } });
    fireEvent.change(screen.getByLabelText("닉네임"), { target: { value: "기흥구 이웃" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "가입 완료" }));
    await screen.findByRole("heading", { name: "가입을 완료했습니다" });
    const call = request.mock.calls.find(([path]) => path === "/auth/signup");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ email: "resident@example.com", password: "Signup-test123!", region_id: 3, nickname: "기흥구 이웃", email_ticket: "verified-ticket", identity_ticket: "mock-identity-ticket", terms_accepted: true, privacy_accepted: true, policy_version: "2026-10-27" });
    expect(localStorage.getItem("token")).toBeNull();
  });
});
