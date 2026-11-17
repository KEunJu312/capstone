import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DragonContext, DragonProvider, dragonStageIndex } from "../components/DragonProvider";
import FloatingDragon, { boundedDragonPosition } from "../components/FloatingDragon";
import CommunityDragon from "../components/CommunityDragon";
import { jsonResponse } from "../testUtils";

jest.mock("next/navigation", () => ({ usePathname: () => "/" }));

beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); localStorage.setItem("token", "pet-test"); });
afterEach(() => jest.restoreAllMocks());
function app() { return <DragonProvider><CommunityDragon /><FloatingDragon /></DragonProvider>; }

it("에너지 갱신 실패에도 마지막 확인한 펫을 유지하고 사용자 숨김만 적용한다", () => {
  const state = { points: 100, failed: true, visible: true, retry: jest.fn(), show: jest.fn(), hide: jest.fn(), paused: true,
    motionClass: "", setPaused: jest.fn(), notice: null, updateNotice: jest.fn(), acknowledgeNotice: jest.fn(), appearance:null, selectAppearance:jest.fn(), appearanceStatus:"ready" as const, appearanceError:"" };
  const {rerender} = render(<DragonContext.Provider value={state}><FloatingDragon /></DragonContext.Provider>);
  expect(screen.getByRole("region", {name:"화면 마스코트"})).toBeVisible();
  rerender(<DragonContext.Provider value={{...state,visible:false}}><FloatingDragon /></DragonContext.Provider>);
  expect(screen.queryByRole("region", {name:"화면 마스코트"})).not.toBeInTheDocument();
});

it.each([[0,0],[99,0],[100,1],[499,1],[500,2],[1999,2],[2000,3],[999999,3]])("공동 에너지 %s에서 성장 단계 %s", (points, stage) => {
  expect(dragonStageIndex(points)).toBe(stage);
});

it("계정의 이전 펫 모습을 서버에 저장·복원하고 에너지를 유지한다", async () => {
  localStorage.setItem("token", "account-a");
  let appearance:number|null=null;
  jest.spyOn(globalThis,"fetch").mockImplementation(async (url,init) => {
    if(String(url).endsWith('/account/pet')) {
      if(init?.method==='PUT')appearance=JSON.parse(String(init.body)).appearance;
      return jsonResponse({appearance});
    }
    return jsonResponse({current_dragon_point:500});
  });
  const view=render(app());
  const select=await screen.findByRole("combobox",{name:"펫 모습"});
  await waitFor(()=>expect(select).toBeEnabled());
  fireEvent.change(select,{target:{value:"0"}});
  await screen.findByRole("button",{name:"신비한 용의 알 이동"});
  expect(appearance).toBe(0);
  expect(screen.getByText("현재 에너지 500 P")).toBeVisible();
  expect(localStorage.getItem("moyeoyong:dragon:appearance")).toBeNull();
  view.unmount();render(app());
  await screen.findByRole("button",{name:"신비한 용의 알 이동"});
  fireEvent.change(screen.getByRole("combobox",{name:"펫 모습"}),{target:{value:"2"}});
  await screen.findByRole("button",{name:"활기찬 꼬마 용 이동"});
  expect(appearance).toBeNull();
});

it.each(["3","-1","NaN","1.5",'{}',"999"])("저장된 모습 %s는 아직 성장하지 않은 모습을 열지 않는다", async saved => {
  localStorage.setItem("moyeoyong:dragon:appearance",saved);
  jest.spyOn(globalThis,"fetch").mockImplementation(async url => jsonResponse(String(url).endsWith("/account/pet") ? {appearance:null} : {current_dragon_point:100}));
  render(app());
  expect(await screen.findByRole("button",{name:"깨어나는 아기 용 이동"})).toBeVisible();
  expect(screen.getByRole("combobox",{name:"펫 모습"}).querySelectorAll("option")).toHaveLength(2);
});

it("홈과 떠 있는 마스코트가 한 번 조회한 실제 에너지를 공유한다", async () => {
  const request = jest.spyOn(globalThis, "fetch").mockImplementation(async url => jsonResponse(String(url).endsWith("/account/pet") ? {appearance:null} : {current_dragon_point:100}));
  render(app());
  expect(await screen.findByRole("button", { name: "깨어나는 아기 용 이동" })).toBeVisible();
  expect(screen.getByText("현재 에너지 100 P")).toBeVisible();
  expect(request.mock.calls.filter(([url]) => String(url).endsWith("dragon-status"))).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "마스코트 숨기기" }));
  expect(screen.queryByRole("region", { name: "화면 마스코트" })).not.toBeInTheDocument();
  expect(localStorage.getItem("moyeoyong:dragon:hidden")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "화면 마스코트 다시 표시" }));
  expect(await screen.findByRole("region", { name: "화면 마스코트" })).toBeVisible();
  expect(request.mock.calls.filter(([url]) => String(url).endsWith("dragon-status"))).toHaveLength(1);
});

it("다시 방문해도 숨김·정지 설정을 유지하고 키보드로 이동·복원·숨긴다", async () => {
  localStorage.setItem("moyeoyong:dragon:hidden", "true");
  localStorage.setItem("moyeoyong:dragon:paused", "true");
  localStorage.setItem("moyeoyong:dragon:position", '{"x":100,"y":100}');
  jest.spyOn(globalThis, "fetch").mockImplementation(async url => jsonResponse(String(url).endsWith("/account/pet") ? {appearance:null} : {current_dragon_point:0}));
  render(app());
  fireEvent.click(await screen.findByRole("button", { name: "화면 마스코트 다시 표시" }));
  const handle = await screen.findByRole("button", { name: "신비한 용의 알 이동" });
  expect(screen.getByRole("button", { name: "마스코트 움직임 재개" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.keyDown(handle, { key: "ArrowRight", shiftKey: true });
  expect(JSON.parse(localStorage.getItem("moyeoyong:dragon:position")!)).toEqual({ x: 140, y: 100 });
  fireEvent.keyDown(handle, { key: "Home" });
  expect(JSON.parse(localStorage.getItem("moyeoyong:dragon:position")!).x).toBe(innerWidth - 168);
  fireEvent.keyDown(handle, { key: "Escape" });
  expect(screen.queryByRole("region", { name: "화면 마스코트" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "화면 마스코트 다시 표시" })).toHaveFocus();
});

it("손상된 위치·작은 화면에서도 화면 밖으로 벗어나지 않는다", () => {
  expect(boundedDragonPosition({ x: Infinity, y: NaN }, 320, 600)).toEqual({ x: 152, y: 304 });
  expect(boundedDragonPosition({ x: -999, y: -999 }, 320, 600, 70)).toEqual({ x: 8, y: 70 });
  expect(boundedDragonPosition({ x: 9999, y: 9999 }, 320, 600, 70)).toEqual({ x: 168, y: 320 });
  expect(boundedDragonPosition({ x: 152, y: 384 }, 320, 600).y + 208).toBeLessThan(600 - 64);
});

it("저장소 차단과 잘못된 서버 숫자에도 임의 단계로 표시하지 않는다", async () => {
  jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("storage blocked"); });
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage blocked"); });
  const request = jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse({ current_dragon_point: -1 })).mockResolvedValue(jsonResponse({ current_dragon_point: 500 }));
  render(app());
  expect(await screen.findByText("마스코트 에너지를 불러오지 못했어요.")).toHaveAttribute("role", "status");
  expect(screen.queryByRole("region", { name: "화면 마스코트" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "에너지 다시 불러오기" }));
  await screen.findByText("현재 에너지 500 P");
  expect(screen.queryByRole("region", { name: "화면 마스코트" })).not.toBeInTheDocument();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  jest.spyOn(Date, "now").mockReturnValue(Date.now() + 61000);
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(screen.queryByRole("region", { name: "화면 마스코트" })).not.toBeInTheDocument();
});
