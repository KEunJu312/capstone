import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it.each([true, false])("503 안내에서 재시도하면 정상 조회 결과로 전환된다: 미션 있음 %s", async (hasMission) => {
    localStorage.setItem("token", "test-token");
    axiosGet.mockRejectedValueOnce({isAxiosError:true,response:{status:503}})
      .mockResolvedValueOnce(response({mission:hasMission ? {id:1,title:"다시 불러온 미션",reward_points:20} : null,verification:null}));

    const { container } = render(<HomeMissionWidget />);
    expect(await screen.findByRole("alert")).toHaveTextContent("미션을 불러오지 못했습니다.");
    expect(container.querySelector(".animate-pulse")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"다시 시도"}));
    await waitFor(() => expect(axiosGet).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    if (hasMission) expect(await screen.findByText("다시 불러온 미션")).toBeInTheDocument();
    else expect(container.querySelector(".home-mission")).not.toBeInTheDocument();
    expect(localStorage.getItem("token")).toBe("test-token");
  });

  it.each(["network error", "timeout"])("반복 %s에도 오류 카드와 재시도 경로를 유지한다", async (message) => {
    localStorage.setItem("token", "test-token");
    axiosGet.mockRejectedValue(message === "timeout" ? {isAxiosError:true,code:"ECONNABORTED"} : new Error(message));
    render(<HomeMissionWidget />);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", {name:"다시 시도"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("미션을 불러오지 못했습니다.");
    expect(axiosGet).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", {name:"다시 시도"})).toBeEnabled();
    expect(localStorage.getItem("token")).toBe("test-token");
  });

  it("재시도 중 401은 오류 카드 대신 로그인 안내로 전환한다", async () => {
    localStorage.setItem("token", "expired-token");
    axiosGet.mockRejectedValueOnce(new Error("network error"))
      .mockRejectedValueOnce({isAxiosError:true,response:{status:401}});
    render(<HomeMissionWidget />);
    fireEvent.click(await screen.findByRole("button", {name:"다시 시도"}));
    expect(await screen.findByRole("link", {name:"로그인하기"})).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("페이지 이탈 후 도착한 실패 응답은 로그인 상태를 변경하지 않는다", async () => {
    localStorage.setItem("token", "test-token");
    let reject!: (reason: unknown) => void;
    axiosGet.mockReturnValue(new Promise((_, failure) => { reject = failure; }));
    const authChanged=jest.fn();
    window.addEventListener("auth-changed",authChanged);
    const {unmount}=render(<HomeMissionWidget />);
    unmount();
    await act(async () => reject({isAxiosError:true,response:{status:401}}));
    expect(localStorage.getItem("token")).toBe("test-token");
    expect(authChanged).not.toHaveBeenCalled();
    window.removeEventListener("auth-changed",authChanged);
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
    axiosGet.mockImplementationOnce(async () => {
      localStorage.setItem("token", "new-token");
      throw { isAxiosError: true, response: { status: 401 } };
    }).mockResolvedValue(response({ mission: { id: 21, title: "새 세션 미션", reward_points: 20 }, verification: null }));

    render(<HomeMissionWidget />);

    await screen.findByText("새 세션 미션");
    expect(localStorage.getItem("token")).toBe("new-token");
  });

  it("새 로그인과 로그아웃 이벤트에 미션 안내가 즉시 동기화된다", async () => {
    axiosGet.mockResolvedValue(response({ mission: { id: 22, title: "로그인 후 미션", reward_points: 20 }, verification: null }));
    render(<HomeMissionWidget />);
    expect(screen.getByRole("link", { name: "로그인하기" })).toBeInTheDocument();
    act(() => { localStorage.setItem("token", "new-token"); window.dispatchEvent(new Event("auth-changed")); });
    await screen.findByText("로그인 후 미션");
    act(() => { localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); });
    expect(screen.queryByText("로그인 후 미션")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하기" })).toBeInTheDocument();
  });
});
