import { fireEvent, render, screen } from "@testing-library/react";
import ServiceHelp from "../components/ServiceHelp";
import { serviceHelp } from "../lib/service-help";

it("비로그인 상태에서도 항목을 선택하고 해당 공지로 이동할 수 있다", () => {
  render(<ServiceHelp />);
  const trigger = screen.getByRole("button", { name: "이용 안내 열기" });
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  for (const topic of serviceHelp) {
    fireEvent.click(screen.getByRole("button", { name: topic.title }));
    expect(screen.getByRole("button", { name: topic.title })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(topic.summary)).toBeVisible();
    expect(screen.getByRole("link", { name: "자세한 안내 보기 →" })).toHaveAttribute("href", topic.href);
  }
  fireEvent.click(screen.getByRole("link", { name: "자세한 안내 보기 →" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("닫으면 선택을 비우고 초점을 돌려주며 새로 열어도 이전 답변이 남지 않는다", () => {
  render(<ServiceHelp />);
  const trigger = screen.getByRole("button", { name: "이용 안내 열기" });
  trigger.focus(); fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: serviceHelp[0].title }));
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(trigger).toHaveFocus();
  expect(document.documentElement.style.overflow).not.toBe("hidden");
  fireEvent.click(trigger);
  expect(screen.queryByRole("link", { name: "자세한 안내 보기 →" })).not.toBeInTheDocument();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { bubbles: true, cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
