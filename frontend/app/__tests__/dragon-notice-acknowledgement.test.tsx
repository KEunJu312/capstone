import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DragonProvider, useDragon } from "../components/DragonProvider";
import Navbar from "../components/Navbar";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";
import { usePathname } from "next/navigation";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
const rows = Array.from({ length: 5 }, (_, index) => ({ id: index + 1, is_read: false, message: "누군가 공감했습니다. ❤️", link: "/posts/1" }));
function Probe() { const pet = useDragon(); return <><span data-testid="notice">{pet.notice?.id ?? "없음"}</span><button onClick={() => pet.acknowledgeNotice("messages")}>쪽지 확인</button><button onClick={() => pet.acknowledgeNotice("notifications")}>알림 확인</button></>; }
beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); configureNavigation("/posts"); setUserToken(); });
afterEach(() => jest.restoreAllMocks());

it("미리보기 한 건을 누르면 나머지 4건은 말풍선으로 반복하지 않고 새 알림만 표시한다", async () => {
  let data = rows;
  jest.spyOn(globalThis, "fetch").mockImplementation(async input => jsonResponse(String(input).endsWith("/users/me") ? { id: 7 } : String(input).endsWith("dragon-status") ? { current_dragon_point: 100 } : data));
  const view = renderWithToast(<DragonProvider><Navbar/><Probe/></DragonProvider>);
  await waitFor(() => expect(screen.getByTestId("notice")).toHaveTextContent("5"));
  fireEvent.click(screen.getByRole("button", { name: "알림" }));
  fireEvent.click(within(screen.getByRole("region", { name: "새로운 알림" })).getAllByText("누군가 공감했습니다. ❤️")[0]);
  await waitFor(() => expect(screen.getByTestId("notice")).toHaveTextContent("없음"));
  await act(async () => { window.dispatchEvent(new Event("notifications-changed")); });
  expect(screen.getByTestId("notice")).toHaveTextContent("없음");
  view.unmount(); renderWithToast(<DragonProvider><Navbar/><Probe/></DragonProvider>);
  await waitFor(() => expect(screen.getByRole("link", { name: "쪽지함" })).toBeVisible());
  expect(screen.getByTestId("notice")).toHaveTextContent("없음");
  data = [...rows, { ...rows[0], id: 6 }];
  await act(async () => { window.dispatchEvent(new Event("notifications-changed")); });
  await waitFor(() => expect(screen.getByTestId("notice")).toHaveTextContent("6"));
});

it.each(["notifications", "messages"])("/%s에 바로 들어가거나 이동해도 현재 알림은 숨기고 읽음 개수는 유지한다", async category => {
  let userId = 7;
  const data = rows.map(row => ({ ...row, link: category === "messages" ? `/messages?message=${row.id}` : row.link }));
  configureNavigation(`/${category}`);
  jest.spyOn(globalThis, "fetch").mockImplementation(async input => jsonResponse(String(input).endsWith("/users/me") ? { id: userId } : String(input).endsWith("dragon-status") ? { current_dragon_point: 0 } : data));
  const view = renderWithToast(<DragonProvider><Navbar/><Probe/></DragonProvider>);
  await screen.findByRole("link", { name: "쪽지함" });
  expect(screen.getByTestId("notice")).toHaveTextContent("없음");
  expect(data.every(row => !row.is_read)).toBe(true);
  (usePathname as jest.Mock).mockReturnValue("/posts"); view.rerender(<DragonProvider><Navbar/><Probe/></DragonProvider>);
  await waitFor(() => expect(screen.getByTestId("notice")).toHaveTextContent("없음"));
  userId = 8;
  await act(async () => { window.dispatchEvent(new Event("auth-changed")); });
  await waitFor(() => expect(screen.getByTestId("notice")).toHaveTextContent("5"));
});
