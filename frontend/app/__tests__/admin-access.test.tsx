import { act, render, screen, waitFor } from "@testing-library/react";
import AdminLayout from "../admin/layout";
import { configureNavigation, jsonResponse, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); });
afterEach(() => jest.restoreAllMocks());

it.each(["/admin", "/admin/tools", "/admin/missions", "/admin/support", "/admin/users", "/admin/certifications"])("blocks a resident opening %s directly", async path => {
  const router = configureNavigation(path); setUserToken();
  jest.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ is_admin: false, role: "RESIDENT", permissions: [] }));
  render(<AdminLayout><p>관리 전용 내용</p></AdminLayout>);
  expect(screen.queryByText("관리 전용 내용")).not.toBeInTheDocument();
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  expect(screen.queryByText("관리 전용 내용")).not.toBeInTheDocument();
});

it.each(["/admin/missions", "/admin/support", "/admin/users", "/admin/certifications"])("%s에서 관리자 메인으로 돌아가는 링크를 제공한다", async path => {
  configureNavigation(path); setUserToken();
  jest.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ is_admin: true }));
  render(<AdminLayout><p>관리 화면</p></AdminLayout>);
  await screen.findByText("관리 화면");
  if (path === "/admin/support") expect(screen.queryByRole("link", { name: "이전" })).not.toBeInTheDocument();
  else expect(screen.getByRole("link", { name: "이전" })).toHaveAttribute("href", "/admin");
});

it("does not request admin content without a session", () => {
  const router = configureNavigation("/admin"); const request = jest.spyOn(globalThis, "fetch");
  render(<AdminLayout><p>관리 전용 내용</p></AdminLayout>);
  expect(router.replace).toHaveBeenCalledWith("/login"); expect(request).not.toHaveBeenCalled();
});

it("does not expose member information to a moderator", async () => {
  const router = configureNavigation("/admin/users"); setUserToken();
  jest.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ is_admin: false, role: "MODERATOR", permissions: ["posts.moderate"] }));
  render(<AdminLayout><p>회원 개인정보</p></AdminLayout>);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  expect(screen.queryByText("회원 개인정보")).not.toBeInTheDocument();
});

it.each(["auth-changed", "storage", "focus"])("rechecks authorization after %s and ignores stale results", async event => {
  configureNavigation("/admin"); setUserToken();
  let reply: (response: Response) => void = () => {};
  jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse({ is_admin: true }))
    .mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }));
  render(<AdminLayout><p>관리 전용 내용</p></AdminLayout>);
  await screen.findByText("관리 전용 내용");
  act(() => { window.dispatchEvent(event === "storage" ? new StorageEvent("storage", { key: "token" }) : new Event(event)); });
  if (event === "focus") expect(screen.getByText("관리 전용 내용")).toBeInTheDocument();
  else expect(screen.queryByText("관리 전용 내용")).not.toBeInTheDocument();
  act(() => { localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); });
  await act(async () => reply(jsonResponse({ is_admin: true })));
  expect(screen.queryByText("관리 전용 내용")).not.toBeInTheDocument();
});
