import { fireEvent, screen, waitFor } from "@testing-library/react";
import LoginPage from "../login/page";
import SignupPage from "../signup/page";
import { configureNavigation, jsonResponse, renderWithToast } from "../testUtils";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

describe("인증 페이지", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    configureNavigation();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("로그인 폼 제출 시 자격 증명을 전송하고 오류를 알린다", async () => {
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        jsonResponse({ detail: "이메일 또는 비밀번호가 올바르지 않습니다." }, 401),
      );
    renderWithToast(<LoginPage />);

    fireEvent.change(screen.getByPlaceholderText("이메일 주소"), {
      target: { value: "resident@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("비밀번호"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, options] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(options?.body))).toEqual({
      email: "resident@example.com",
      password: "wrong-password",
    });
    expect(await screen.findByText("이메일 또는 비밀번호가 올바르지 않습니다.")).toBeInTheDocument();
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("회원가입은 비밀번호 일치와 필수 약관 동의 전에는 다음 단계로 진행하지 않는다", async () => {
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse([]));
    renderWithToast(<SignupPage />);

    fireEvent.change(screen.getByPlaceholderText("이메일 주소"), {
      target: { value: "resident@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("비밀번호"), {
      target: { value: "secret1" },
    });
    fireEvent.change(screen.getByPlaceholderText("비밀번호 확인"), {
      target: { value: "secret2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "다음 단계로" }));

    expect(await screen.findByText("비밀번호가 일치하지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText("STEP 1. 계정 정보")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("필수 입력·약관을 확인하고 지역과 닉네임을 포함해 가입을 완료한다", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).endsWith("/regions")) {
        return Promise.resolve(jsonResponse([{ id: 3, name: "기흥구" }]));
      }
      return Promise.resolve(jsonResponse({ access_token: "registered-token" }));
    });
    renderWithToast(<SignupPage />);

    fireEvent.change(screen.getByPlaceholderText("이메일 주소"), {
      target: { value: "resident@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("비밀번호"), {
      target: { value: "secret1" },
    });
    fireEvent.change(screen.getByPlaceholderText("비밀번호 확인"), {
      target: { value: "secret1" },
    });
    fireEvent.click(screen.getByLabelText("[필수] 서비스 이용약관 동의"));
    fireEvent.click(screen.getByLabelText("[필수] 개인정보 수집 및 이용 동의"));
    fireEvent.click(screen.getByRole("button", { name: "다음 단계로" }));

    expect(await screen.findByText("STEP 2. 프로필 및 동네 설정")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("예: 기흥구보안관"), {
      target: { value: "기흥구 이웃" },
    });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "가입 완료" }));

    expect(await screen.findByText("기흥구 이웃 님, 환영합니다!")).toBeInTheDocument();
    const signupCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith("/auth/signup"),
    );
    expect(signupCall).toBeDefined();
    expect(JSON.parse(String(signupCall?.[1]?.body))).toEqual({
      email: "resident@example.com",
      password: "secret1",
      region_id: 3,
      nickname: "기흥구 이웃",
    });
    expect(localStorage.getItem("token")).toBe("registered-token");
  });
});
