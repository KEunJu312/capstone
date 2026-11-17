import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DragonProvider, latestDragonNotice } from "../components/DragonProvider";
import FloatingDragon from "../components/FloatingDragon";
import CommunityDragon from "../components/CommunityDragon";
import Navbar from "../components/Navbar";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); configureNavigation("/posts"); });
afterEach(() => jest.restoreAllMocks());
const comment = { id: 1, is_read: false, message: "회원님의 글 '공감했습니다...'에 새 댓글이 달렸습니다.", link: "/posts/1" };
const like = { id: 2, is_read: false, message: "누군가 회원님의 글 '새 댓글...'에 공감했습니다. ❤️", link: "/posts/1" };
const message = { id: 3, is_read: false, message: "익명에게서 쪽지가 도착했습니다.", link: "/messages?message=3" };
function app() { return <DragonProvider><Navbar /><CommunityDragon /><FloatingDragon /></DragonProvider>; }

it.each([
  [null, null], [[null, { id: -1, is_read: false, message: "bad" }], null],
  [[comment], { id: 1, kind: "comment" }], [[like, comment], { id: 2, kind: "like" }],
  [[message], { id: 3, kind: "message" }], [[{ ...like, is_read: true }, comment], { id: 1, kind: "comment" }],
  [[{ ...comment, message: "댓글 관련 글이 삭제되었습니다." }], { id: 1, kind: "update" }],
])("알림 유형을 서버 문구로 구분하고 잘못된 값·읽은 알림을 제외한다: %#", (rows, expected) => {
  expect(latestDragonNotice(rows)).toEqual(expected);
});

it.each([0, 100, 500, 2000])("에너지 %s의 알림은 알에서 그림, 성장 후 짧은 말로 표시하고 조회를 공유한다", async points => {
  setUserToken(); let rows = [comment];
  const request = jest.spyOn(globalThis, "fetch").mockImplementation(input => Promise.resolve(jsonResponse(
    String(input).endsWith("/account/pet") ? {appearance:null} : String(input).endsWith("/users/me") ? { is_admin: false } : String(input).endsWith("dragon-status") ? { current_dragon_point: points } : rows
  )));
  renderWithToast(app());
  const pet = await screen.findByRole("region", { name: "화면 마스코트" });
  const bubble = await within(pet).findByRole("link", { name: "댓글이 달렸어요 · 확인" });
  expect(bubble).toHaveAttribute("href", "/notifications");
  expect(bubble.textContent).toBe(points === 0 ? "" : "댓글이 달렸어요");
  expect(pet).not.toHaveTextContent("공감했습니다...");
  expect(request.mock.calls.filter(([url]) => String(url).endsWith("/posts/my/notifications"))).toHaveLength(1);
  await act(async () => { rows = [{ ...comment, is_read: true }]; window.dispatchEvent(new Event("notifications-changed")); });
  await waitFor(() => expect(within(pet).queryByRole("link")).not.toBeInTheDocument());
});

it("새 공감·쪽지를 표시하고 읽음 처리나 로그아웃 뒤 말풍선을 남기지 않는다", async () => {
  setUserToken(); let rows = [like];
  jest.spyOn(globalThis, "fetch").mockImplementation(input => Promise.resolve(jsonResponse(
    String(input).endsWith("/account/pet") ? {appearance:null} : String(input).endsWith("/users/me") ? { is_admin: false } : String(input).endsWith("dragon-status") ? { current_dragon_point: 0 } : rows
  )));
  renderWithToast(app());
  expect(await screen.findByRole("link", { name: "공감이 도착했어요 · 확인" })).toBeVisible();
  await act(async () => { rows = [message]; window.dispatchEvent(new Event("notifications-changed")); });
  expect(await screen.findByRole("link", { name: "쪽지가 왔어요 · 확인" })).toHaveAttribute("href", "/messages");
  await act(async () => { localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); });
  expect(screen.queryByRole("link", { name: "쪽지가 왔어요 · 확인" })).not.toBeInTheDocument();
});

it("계정이 바뀐 뒤 도착한 이전 알림 응답은 펫에 표시하지 않는다", async () => {
  setUserToken(); let old!: (response: Response) => void;
  jest.spyOn(globalThis, "fetch").mockImplementation(input => {
    if (String(input).endsWith("/users/me")) return Promise.resolve(jsonResponse({ is_admin: false }));
    if (String(input).endsWith("/account/pet")) return Promise.resolve(jsonResponse({appearance:null}));
    if (String(input).endsWith("dragon-status")) return Promise.resolve(jsonResponse({ current_dragon_point: 100 }));
    return new Promise(resolve => { old = resolve; });
  });
  renderWithToast(app()); await waitFor(() => expect(old).toBeDefined());
  await act(async () => { localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); });
  await act(async () => old(jsonResponse([comment])));
  expect(screen.queryByRole("link", { name: "댓글이 달렸어요 · 확인" })).not.toBeInTheDocument();
});

it("동작 줄이기에서는 정지로 안내하고 사용자가 재생하면 홈·펫 모두 같은 설정을 유지한다", async () => {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  jest.spyOn(window, "matchMedia").mockReturnValue({ ...media, matches: true });
  setUserToken();
  jest.spyOn(globalThis, "fetch").mockImplementation(async url => jsonResponse(String(url).endsWith("/account/pet") ? {appearance:null} : {current_dragon_point:0}));
  const view = renderWithToast(<DragonProvider><CommunityDragon /><FloatingDragon /></DragonProvider>);
  const resume = await screen.findByRole("button", { name: "마스코트 움직임 재개" });
  expect(screen.getByRole("button", { name: "화면 마스코트 다시 표시" })).toHaveClass("dragon-paused");
  fireEvent.click(resume);
  expect(screen.getByRole("region", { name: "화면 마스코트" })).toHaveClass("dragon-playing");
  expect(screen.getByRole("button", { name: "화면 마스코트 다시 표시" })).toHaveClass("dragon-playing");
  expect(localStorage.getItem("moyeoyong:dragon:paused")).toBe("false");
  view.unmount(); renderWithToast(<DragonProvider><CommunityDragon /><FloatingDragon /></DragonProvider>);
  expect(await screen.findByRole("button", { name: "마스코트 움직임 멈춤" })).toBeVisible();
});
