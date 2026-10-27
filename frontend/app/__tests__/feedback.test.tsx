import { useState } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useToast } from "../components/ToastContext";
import { renderWithToast } from "../testUtils";

function FeedbackTrigger({ commit }: { commit: () => void }) {
  const { showToast, confirmAction, requestText } = useToast();
  const [reason, setReason] = useState("");
  return <><button onClick={() => showToast("변경했습니다.")}>결과 알림</button>
    <button onClick={async () => { if (await confirmAction("삭제한 정보는 복구할 수 없습니다.", { title: "삭제 확인", confirmLabel: "삭제", danger: true })) commit(); }}>삭제 시작</button>
    <button onClick={async () => setReason((await requestText("내용을 적어 주세요.", "기본 사유")) ?? "취소됨")}>사유 입력</button><output>{reason}</output></>;
}

describe("공통 피드백", () => {
  afterEach(() => jest.useRealTimers());
  it("확인 전과 취소 시에는 작업을 실행하지 않는다", async () => {
    const commit = jest.fn(); renderWithToast(<FeedbackTrigger commit={commit} />);
    fireEvent.click(screen.getByRole("button", { name: "삭제 시작" }));
    const dialog = screen.getByRole("alertdialog", { name: "삭제 확인" });
    expect(commit).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(commit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "삭제 시작" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
  });
  it("입력 모달의 기본값을 유지하고 편집 결과를 전달한다", async () => {
    renderWithToast(<FeedbackTrigger commit={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "사유 입력" }));
    expect(screen.getByRole("textbox")).toHaveValue("기본 사유");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "내용을 보완해 주세요." } });
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "확인" }));
    expect(await screen.findByText("내용을 보완해 주세요.")).toBeInTheDocument();
  });
  it("토스트를 읽는 동안 자동 닫기를 멈추고 직접 닫을 수 있다", () => {
    jest.useFakeTimers(); renderWithToast(<FeedbackTrigger commit={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "결과 알림" }));
    const snackbar = screen.getByText("변경했습니다.").closest(".seed-snackbar")!;
    fireEvent.pointerEnter(snackbar);
    act(() => jest.advanceTimersByTime(6000));
    expect(screen.getByText("변경했습니다.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "알림 닫기" }));
    expect(screen.queryByText("변경했습니다.")).not.toBeInTheDocument();
  });
});
