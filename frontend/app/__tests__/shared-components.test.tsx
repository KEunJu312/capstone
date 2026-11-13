import { DragonProvider } from "../components/DragonProvider";
import { act, fireEvent, render, screen } from "@testing-library/react";
import CommunityDragon from "../components/CommunityDragon";
import { useToast } from "../components/ToastContext";
import { jsonResponse, renderWithToast } from "../testUtils";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

function ToastTrigger() {
  const { showToast } = useToast();
  return <button onClick={() => showToast("작업이 완료되었습니다.", "success")}>알림 표시</button>;
}

describe("공통 컴포넌트", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("토스트 알림을 표시하고 4초 후 자동으로 닫는다", () => {
    jest.useFakeTimers();
    renderWithToast(<ToastTrigger />);

    fireEvent.click(screen.getByRole("button", { name: "알림 표시" }));
    expect(screen.getByText("작업이 완료되었습니다.")).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(4000);
    });
    expect(screen.queryByText("작업이 완료되었습니다.")).not.toBeInTheDocument();
  });

  it("커뮤니티 용의 에너지를 받아 성장 단계를 표시한다", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ current_dragon_point: 150 }),
    );
    render(<DragonProvider><CommunityDragon /></DragonProvider>);

    expect(await screen.findByText(/Lv\.2/)).toBeInTheDocument();
    expect(screen.getByText("현재 에너지 150 P")).toBeInTheDocument();
    expect(screen.getByText("다음 진화까지 350 P")).toBeInTheDocument();
    expect(screen.getByAltText("깨어나는 아기 용")).toBeInTheDocument();
  });

  it("용 상태 API 오류에 임의 숫자를 표시하지 않고 재시도한다", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse({ detail: "unavailable" }, 503))
      .mockResolvedValueOnce(jsonResponse({ current_dragon_point: 500 }));
    render(<DragonProvider><CommunityDragon /></DragonProvider>);

    expect(await screen.findByText("마스코트 에너지를 불러오지 못했어요.")).toHaveAttribute("role", "status");
    expect(screen.queryByText(/1,200 P/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "에너지 다시 불러오기" }));
    expect(await screen.findByText("현재 에너지 500 P")).toBeInTheDocument();
  });
});
