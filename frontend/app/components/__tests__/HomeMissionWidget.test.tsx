import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import axios, { AxiosHeaders, type AxiosResponse } from "axios";
import HomeMissionWidget from "../HomeMissionWidget";

interface DailyMissionResponse {
  mission: { id: number; title: string; reward_points: number } | null;
  verification: { status: string } | null;
}

function response(
  data: DailyMissionResponse,
): AxiosResponse<DailyMissionResponse> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
  };
}

describe("HomeMissionWidget", () => {
  let axiosGet: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    axiosGet = jest.spyOn(axios, "get");
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it("비로그인 사용자는 로그인 안내를 보고 API를 호출하지 않는다", () => {
    render(<HomeMissionWidget />);

    expect(
      screen.getByRole("heading", { name: /데일리 미션/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(axiosGet).not.toHaveBeenCalled();
  });

  it("로그인 사용자의 쿠키 세션으로 오늘의 미션을 요청한다", async () => {
    localStorage.setItem("token", "test-token");
    axiosGet.mockResolvedValue(response({ mission: null, verification: null }));

    render(<HomeMissionWidget />);

    await waitFor(() => expect(axiosGet).toHaveBeenCalledTimes(1));
    expect(axiosGet.mock.calls[0][1]).toMatchObject({
      withCredentials: true, headers: { "x-browser-session": "1" },
    });
  });

  it("오늘의 미션이 없으면 미션 위젯을 표시하지 않는다", async () => {
    localStorage.setItem("token", "test-token");
    axiosGet.mockResolvedValue(response({ mission: null, verification: null }));

    render(<HomeMissionWidget />);

    await waitFor(() => expect(axiosGet).toHaveBeenCalledTimes(1));
    expect(
      screen.queryByRole("heading", { name: /데일리 미션/ }),
    ).not.toBeInTheDocument();
  });

  it("인증 내역이 없으면 미션 참여와 포인트를 표시한다", async () => {
    localStorage.setItem("token", "test-token");
    axiosGet.mockResolvedValue(
      response({
        mission: { id: 1, title: "동네 산책 인증", reward_points: 20 },
        verification: null,
      }),
    );

    render(<HomeMissionWidget />);

    expect(await screen.findByText("동네 산책 인증")).toBeInTheDocument();
    expect(screen.getByText("+20P 지급")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "미션 참여하기" }),
    ).toHaveAttribute("href", "/missions");
  });

  it.each([
    ["PENDING", "승인 대기 중", "대기중"],
    ["APPROVED", "완료 내역 보기", "완료"],
    ["REJECTED", "다시 인증하기", "반려됨"],
  ])("%s 인증 상태를 알맞게 표시한다", async (status, action, badge) => {
    localStorage.setItem("token", "test-token");
    axiosGet.mockResolvedValue(
      response({
        mission: { id: 2, title: "분리배출 인증", reward_points: 10 },
        verification: { status },
      }),
    );

    render(<HomeMissionWidget />);

    expect(await screen.findByText("분리배출 인증")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: action })).toHaveAttribute(
      "href",
      "/missions",
    );
    expect(screen.getByText(badge)).toBeInTheDocument();
  });

  it("요청이 실패해도 로딩을 끝내고 빈 미션 상태를 유지한다", async () => {
    localStorage.setItem("token", "test-token");
    axiosGet.mockRejectedValue(new Error("network error"));
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

    const { container } = render(<HomeMissionWidget />);

    await waitFor(() =>
      expect(consoleError).toHaveBeenCalledWith(
        "미션 정보를 불러오지 못했습니다.",
        expect.any(Error),
      ),
    );
    expect(container.querySelector(".animate-pulse")).not.toBeInTheDocument();
    expect(screen.queryByText("network error")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /데일리 미션/ }),
    ).not.toBeInTheDocument();
  });

  it("401이면 만료 토큰을 지우고 오류 대신 로그인 안내를 표시한다", async () => {
    localStorage.setItem("token", "expired-token");
    axiosGet.mockRejectedValue({ isAxiosError: true, response: { status: 401 } });
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    const authChanged = jest.fn();
    window.addEventListener("auth-changed", authChanged);

    render(<HomeMissionWidget />);

    expect(await screen.findByRole("link", { name: "로그인하기" })).toBeInTheDocument();
    expect(localStorage.getItem("token")).toBeNull();
    expect(authChanged).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
    window.removeEventListener("auth-changed", authChanged);
  });

  it("이전 요청의 401이 새 로그인 토큰을 삭제하지 않는다", async () => {
    localStorage.setItem("token", "expired-token");
    axiosGet.mockImplementation(async () => {
      localStorage.setItem("token", "new-token");
      throw { isAxiosError: true, response: { status: 401 } };
    });

    render(<HomeMissionWidget />);

    await screen.findByRole("link", { name: "로그인하기" });
    expect(localStorage.getItem("token")).toBe("new-token");
  });
});
