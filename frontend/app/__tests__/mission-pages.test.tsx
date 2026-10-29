import { fireEvent, screen, waitFor } from "@testing-library/react";
import axios, { AxiosHeaders, type AxiosResponse } from "axios";
import AdminMissionPage from "../admin/missions/page";
import DailyMissionPage from "../missions/page";
import { configureNavigation, renderWithToast, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

function axiosResponse<T>(data: T): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
  };
}

describe("데일리 미션", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    configureNavigation();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: jest.fn(() => "blob:test-photo"),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([401, 403])("관리 미션 API가 %i이면 화면을 숨기고 안전한 경로로 이동한다", async status => {
    setUserToken();
    const router = configureNavigation();
    jest.spyOn(axios, "get").mockRejectedValue({ isAxiosError: true, response: { status } });
    renderWithToast(<AdminMissionPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(status === 401 ? "/login" : "/"));
    expect(screen.queryByText("데일리 미션 관리")).not.toBeInTheDocument();
  });

  it("비로그인 사용자를 미션 페이지에서 로그인으로 안내한다", () => {
    const router = configureNavigation();
    renderWithToast(<DailyMissionPage />);

    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("미션이 없으면 빈 상태와 홈 이동 기능을 표시한다", async () => {
    setUserToken();
    const get = jest.spyOn(axios, "get").mockResolvedValue(
      axiosResponse({ mission: null, verification: null }),
    );
    const router = configureNavigation();
    renderWithToast(<DailyMissionPage />);

    expect(await screen.findByText("미션이 없습니다.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "홈으로 돌아가기" }));
    expect(router.push).toHaveBeenCalledWith("/");
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("선택한 사진을 제출하고 승인 대기 상태로 전환한다", async () => {
    setUserToken();
    const get = jest.spyOn(axios, "get").mockResolvedValue(
      axiosResponse({
        mission: {
          id: 14,
          title: "텀블러 사용하기",
          description: "개인 텀블러를 사용해요.",
          reward_points: 25,
          mission_date: "2026-10-13",
        },
        verification: null,
      }),
    );
    const post = jest.spyOn(axios, "post").mockResolvedValue(axiosResponse({}));
    const { container } = renderWithToast(<DailyMissionPage />);

    expect(await screen.findByRole("heading", { name: "텀블러 사용하기" })).toBeInTheDocument();
    const photo = new File(["image"], "mission.png", { type: "image/png" });
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [photo] },
    });
    expect(await screen.findByAltText("인증 사진 미리보기")).toHaveAttribute("src", "blob:test-photo");
    fireEvent.click(screen.getByRole("button", { name: "미션 인증 제출하기" }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0][0]).toMatch(/\/missions\/14\/verify$/);
    expect(post.mock.calls[0][1]).toBeInstanceOf(FormData);
    expect(await screen.findByText("심사 대기")).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("관리자 심사 대기열에서 인증을 승인한다", async () => {
    setUserToken();
    const get = jest.spyOn(axios, "get").mockImplementation((url) => {
      if (String(url).endsWith("/missions/admin/list")) {
        return Promise.resolve(axiosResponse({ items: [] }));
      }
      return Promise.resolve(
        axiosResponse({
          items: [{
            id: 37,
            mission_id: 14,
            user_email: "resident@example.com",
            photo_url: "/uploads/mission.png",
            status: "PENDING",
            submitted_at: "2026-10-13T00:00:00",
            mission_title: "텀블러 사용하기",
          }],
        }),
      );
    });
    const post = jest.spyOn(axios, "post").mockResolvedValue(axiosResponse({}));
    renderWithToast(<AdminMissionPage />);

    expect(await screen.findByText("텀블러 사용하기")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "승인 (포인트 지급)" }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0][0]).toMatch(/\/missions\/verifications\/37\/approve$/);
    expect(get).toHaveBeenCalled();
  });

  it("관리자는 사유를 입력해 미션 인증을 반려한다", async () => {
    setUserToken();
    jest.spyOn(axios, "get").mockResolvedValue(
      axiosResponse({
        items: [{
          id: 38,
          mission_id: 14,
          user_email: "resident@example.com",
          photo_url: "/uploads/mission.png",
          status: "PENDING",
          submitted_at: "2026-10-13T00:00:00",
          mission_title: "텀블러 사용하기",
        }],
      }),
    );
    const post = jest.spyOn(axios, "post").mockResolvedValue(axiosResponse({}));
    renderWithToast(<AdminMissionPage />);

    expect(await screen.findByText("텀블러 사용하기")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "반려" }));
    fireEvent.change(screen.getByPlaceholderText("반려 사유 입력 (예: 메모 날짜 불일치)"), {
      target: { value: "인증 사진에서 날짜가 확인되지 않습니다." },
    });
    fireEvent.click(screen.getByRole("button", { name: "반려 확정" }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        expect.stringContaining("/missions/verifications/38/reject?reject_reason="),
        {},
        expect.any(Object),
      ),
    );
  });

  it("관리자 미션 생성 탭에서 새 미션을 등록한다", async () => {
    setUserToken();
    const get = jest.spyOn(axios, "get").mockResolvedValue(
      axiosResponse({ items: [] }),
    );
    const post = jest.spyOn(axios, "post").mockResolvedValue(axiosResponse({}));
    renderWithToast(<AdminMissionPage />);

    fireEvent.click(await screen.findByRole("button", { name: "미션 등록 및 내역" }));
    fireEvent.change(screen.getByPlaceholderText(/^예: 텀블러 사용하기/), {
      target: { value: "대중교통 이용하기" },
    });
    fireEvent.change(screen.getByPlaceholderText("예: 개인 텀블러를 사용한 사진을 찍어주세요."), {
      target: { value: "버스 이용 사진을 인증해요." },
    });
    fireEvent.click(screen.getByRole("button", { name: "미션 등록하기" }));

    await waitFor(() => expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/missions\/admin\/create$/),
      expect.objectContaining({
        title: "대중교통 이용하기",
        description: "버스 이용 사진을 인증해요.",
      }),
      expect.any(Object),
    ));
    expect(get).toHaveBeenCalled();
  });
});
