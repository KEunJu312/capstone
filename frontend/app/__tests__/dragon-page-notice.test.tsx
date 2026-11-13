import { act, fireEvent, render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import DragonPageNotice from "../components/DragonPageNotice";

jest.mock("next/navigation", () => ({ usePathname: jest.fn() }));
beforeEach(() => { jest.useFakeTimers(); jest.mocked(usePathname).mockReturnValue("/posts"); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it.each([
  ["/posts", "동네 소식", "issue"], ["/volunteers/detail", "지역 참여", "participation"],
  ["/missions", "데일리 미션", "mission"], ["/shop", "포인트 상점", "shop"],
  ["/messages", "쪽지", "mail"], ["/notifications", "알림", "alert"], ["/mypage", "마이페이지", "profile"],
])("%s 메뉴에 Astryx 테마와 같은 선형 아이콘을 5초간 표시한다", (path, label) => {
  jest.mocked(usePathname).mockReturnValue(path);
  render(<DragonPageNotice suppressed={false} />);
  const bubble = screen.getByRole("img", { name: `${label} 안내` });
  expect(bubble.querySelector("svg.ui-icon")).toHaveAttribute("aria-hidden", "true");
  act(() => jest.advanceTimersByTime(4999)); expect(bubble).toBeVisible();
  act(() => jest.advanceTimersByTime(1)); expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

it("백그라운드 시간은 제외하고 화면을 보고 있는 시간만 센다", () => {
  const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
  render(<DragonPageNotice suppressed={false} />);
  act(() => jest.advanceTimersByTime(10000));
  hidden.mockReturnValue(false); fireEvent(document, new Event("visibilitychange"));
  act(() => jest.advanceTimersByTime(2000));
  hidden.mockReturnValue(true); fireEvent(document, new Event("visibilitychange"));
  act(() => jest.advanceTimersByTime(10000));
  hidden.mockReturnValue(false); fireEvent(document, new Event("visibilitychange"));
  act(() => jest.advanceTimersByTime(2999)); expect(screen.getByRole("img")).toBeVisible();
  act(() => jest.advanceTimersByTime(1)); expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

it("경로 변경으로 안내가 바뀌고 실제 알림이 있으면 오래된 안내를 뒤늦게 표시하지 않는다", () => {
  const view = render(<DragonPageNotice suppressed={false} />);
  act(() => jest.advanceTimersByTime(4000));
  jest.mocked(usePathname).mockReturnValue("/volunteers");
  view.rerender(<DragonPageNotice suppressed={false} />);
  expect(screen.getByRole("img", { name: "지역 참여 안내" })).toBeVisible();
  view.rerender(<DragonPageNotice suppressed />);
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(5000));
  view.rerender(<DragonPageNotice suppressed={false} />);
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  jest.mocked(usePathname).mockReturnValue("/login"); view.rerender(<DragonPageNotice suppressed={false} />);
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
