import { fireEvent, screen, within } from "@testing-library/react";
import AccountSettings from "../components/AccountSettings";
import { accountRequest } from "../lib/api";
import { configureNavigation, renderWithToast } from "../testUtils";
jest.mock("next/navigation", () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);
beforeEach(() => { jest.clearAllMocks(); configureNavigation(); request.mockImplementation(async path => path === "/account/verification-options" ? { phone_enabled: false } : { challenge_id: "fake", message: "인증번호를 발송했습니다." }); });
it("관리자는 이메일·본인·거주 인증 절차 없이 면제 안내를 표시한다", async () => {
  renderWithToast(<AccountSettings info={{ email: "admin@example.test", is_admin: true, login_provider: "LOCAL" }} onUpdate={jest.fn()} onLogout={jest.fn()} />);
  await screen.findAllByText("관리자 인증 면제");
  expect(screen.queryByRole("button", { name: "인증번호 받기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "휴대폰 본인확인" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "거주 지역 인증" })).toBeInTheDocument();
  expect(screen.getByText("관리자는 이메일·본인확인·거주 지역 인증 없이 이용할 수 있습니다.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "현재 위치로 인증" })).not.toBeInTheDocument();
});
it("발송 안내와 발송 실패는 이메일 인증 영역 안에 표시한다", async () => {
  renderWithToast(<AccountSettings info={{ email: "resident@example.test", login_provider: "LOCAL" }} onUpdate={jest.fn()} onLogout={jest.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "인증번호 받기" }));
  const group = screen.getByRole("group", { name: "이메일 인증" });
  expect(await within(group).findByRole("status")).toHaveTextContent("인증번호를 발송했습니다.");
  request.mockRejectedValueOnce(new Error("발송 실패"));
  fireEvent.click(screen.getByRole("button", { name: "인증번호 받기" }));
  expect(await within(group).findByRole("alert")).toHaveTextContent("발송 실패");
  expect(within(group).queryByRole("status")).not.toBeInTheDocument();
});
