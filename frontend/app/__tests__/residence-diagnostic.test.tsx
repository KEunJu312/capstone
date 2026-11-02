import { fireEvent, screen } from "@testing-library/react";
import ResidenceVerification from "../components/ResidenceVerification";
import { accountRequest } from "../lib/api";
import { renderWithToast } from "../testUtils";
jest.mock("../lib/api", () => ({ accountRequest: jest.fn() }));
const request = jest.mocked(accountRequest);

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
});

function position(accuracy: number) {
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
    getCurrentPosition: (success: (p: unknown) => void) => success({ coords: { latitude: 37.28, longitude: 127.11, accuracy }, timestamp: Date.now() }),
  } });
}
function start() {
  const update = jest.fn();
  renderWithToast(<ResidenceVerification info={{ region_name: "경기도 용인시 기흥구" }} onUpdate={update} />);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "현재 위치로 인증" }));
  return update;
}

it("오차 초과도 구와 두 차례 측정 오차를 보여주되 인증 저장은 요청하지 않는다", async () => {
  position(2400);
  request.mockResolvedValue({ region_name: "경기도 용인시 기흥구", supported: true });
  const update = start();
  expect(await screen.findByRole("alert")).toHaveTextContent("500m");
  expect(screen.getAllByText("약 2,400m")).toHaveLength(2);
  expect(screen.getByRole("region", { name: "위치 측정 결과" })).toHaveTextContent("경기도 용인시 기흥구");
  expect(request.mock.calls.every(([path]) => path.startsWith("/regions/location?"))).toBe(true);
  expect(update).not.toHaveBeenCalled();
});

it("지역 조회 실패도 오차를 표시하고 오류 응답 원문은 노출하지 않는다", async () => {
  position(2400);
  request.mockRejectedValue(new Error("private upstream details"));
  start();
  await screen.findByRole("alert");
  expect(screen.getAllByText("약 2,400m")).toHaveLength(2);
  expect(screen.getAllByText(/지역 조회 실패/)).toHaveLength(2);
  expect(screen.queryByText(/private upstream/)).not.toBeInTheDocument();
});

it("정확한 좌표는 진단 뒤 기존 인증 API로 전송하고 90일 안내를 표시한다", async () => {
  position(80);
  request.mockImplementation(async path => path.startsWith("/regions/location?") ? { region_name: "경기도 용인시 기흥구", supported: true } : { message: "90일간 유효합니다." });
  const update = start();
  expect(await screen.findByRole("status")).toHaveTextContent("90일");
  expect(screen.getByText("약 80m")).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("/account/residence-verification", expect.objectContaining({ method: "POST" }));
  expect(update).toHaveBeenCalledTimes(1);
});
