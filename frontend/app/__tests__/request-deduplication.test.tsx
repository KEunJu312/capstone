import { accountRequest, fetchCurrentUser } from "../lib/api";
import { jsonResponse } from "../testUtils";

describe("동시 본인 조회 병합", () => {
  beforeEach(() => { jest.clearAllMocks(); });
  afterEach(() => { localStorage.clear(); jest.restoreAllMocks(); });

  it("같은 토큰의 동시 조회는 1회 요청하고 각 소비자가 본문을 읽는다", async () => {
    localStorage.setItem("token", "same-token");
    let resolve!: (response: Response) => void;
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(done => { resolve = done; }));
    const navbar = fetchCurrentUser("same-token");
    const notice = accountRequest("/users/me");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolve(jsonResponse({ is_admin: false }));
    expect(await (await navbar).json()).toEqual({ is_admin: false });
    expect(await notice).toEqual({ is_admin: false });
    fetchMock.mockResolvedValue(jsonResponse({ is_admin: true }));
    expect(await accountRequest("/users/me")).toEqual({ is_admin: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("다른 토큰은 공유하지 않으며 실패한 요청은 다음 시도에 남지 않는다", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ id: 1 }));
    await Promise.all([fetchCurrentUser("first-token"), fetchCurrentUser("second-token")]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await expect(fetchCurrentUser("first-token")).rejects.toThrow("offline");
    expect(await (await fetchCurrentUser("first-token")).json()).toEqual({ id: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("이전 토큰의 늦은 401이 새 로그인 토큰을 삭제하지 않는다", async () => {
    localStorage.setItem("token", "old-token");
    let resolve!: (response: Response) => void;
    jest.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(done => { resolve = done; }));
    const request = accountRequest("/users/me");
    localStorage.setItem("token", "new-token");
    resolve(jsonResponse({ message: "다시 로그인해주세요." }, 401));
    await expect(request).rejects.toThrow("다시 로그인해주세요.");
    expect(localStorage.getItem("token")).toBe("new-token");
  });
});
