import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import NotificationsPage from "../notifications/page";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
const row = { id: 1, message: "상태 변경 알림", link: "/posts/12", created_at: "2026-11-04T00:30:00Z", is_read: false };
beforeEach(() => { jest.resetAllMocks(); localStorage.clear(); setUserToken(); configureNavigation(); });
afterEach(() => jest.restoreAllMocks());

it.each(["503", "network", "html", "object", "null"])("알림 %s 실패를 0건으로 확정하지 않고 재시도한다", async kind => {
  let resolve!: (response: Response) => void;
  jest.spyOn(globalThis, "fetch").mockImplementationOnce(async () => {
    if (kind === "network") throw new TypeError("Failed to fetch");
    if (kind === "html") return { ok: true, status: 200, json: async () => { throw new SyntaxError("Invalid JSON"); } } as unknown as Response;
    return kind === "503" ? jsonResponse({ detail: "unavailable" }, 503) : jsonResponse(kind === "null" ? null : {});
  }).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  renderWithToast(<NotificationsPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("알림을 불러오지 못했습니다.");
  expect(screen.queryByText("안 읽은 알림 0개")).not.toBeInTheDocument();
  expect(screen.queryByText("도착한 알림이 없습니다")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(screen.getByRole("status")).toHaveTextContent("알림을 불러오고 있습니다.");
  expect(screen.queryByText("안 읽은 알림 0개")).not.toBeInTheDocument();
  await act(async () => resolve(jsonResponse([row])));
  expect(await screen.findByText("상태 변경 알림")).toBeVisible();
  expect(screen.getByText("안 읽은 알림 1개")).toBeVisible();
});

it("정상 빈 목록은 로딩 이후에만 0건을 표시한다", async () => {
  let resolve!: (response: Response) => void;
  jest.spyOn(globalThis, "fetch").mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  renderWithToast(<NotificationsPage />);
  expect(screen.queryByText("안 읽은 알림 0개")).not.toBeInTheDocument();
  await act(async () => resolve(jsonResponse([])));
  expect(await screen.findByText("도착한 알림이 없습니다")).toBeVisible();
  expect(screen.getByText("안 읽은 알림 0개")).toBeVisible();
});

it("읽음 저장 실패에도 원문으로 이동하고 기존 미확인 상태를 유지한다", async () => {
  const router = configureNavigation();
  jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse([row])).mockResolvedValueOnce(jsonResponse({}, 503));
  renderWithToast(<NotificationsPage />); fireEvent.click(await screen.findByRole("button", { name: /상태 변경 알림/ }));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/posts/detail?id=12"));
  expect(screen.getByText("안 읽은 알림 1개")).toBeVisible();
});
