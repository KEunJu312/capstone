import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DragonProvider } from "../components/DragonProvider";
import FloatingDragon from "../components/FloatingDragon";
import CommunityDragon from "../components/CommunityDragon";
import { jsonResponse } from "../testUtils";

jest.mock("next/navigation", () => ({ usePathname: () => "/" }));
const app = () => <DragonProvider><CommunityDragon /><FloatingDragon /></DragonProvider>;
const select = () => screen.getByRole("combobox", { name: "펫 모습" });
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); localStorage.setItem("token", "a"); });
afterEach(() => jest.restoreAllMocks());
function requests(pet: (init?: RequestInit) => Promise<Response>) {
  return jest.spyOn(globalThis, "fetch").mockImplementation((url, init) => String(url).endsWith("/account/pet") ? pet(init) : Promise.resolve(jsonResponse({ current_dragon_point: 2000 })));
}

it("다른 기기에서 바꾼 모습을 창으로 돌아오면 다시 조회한다", async () => {
  let saved = 1;
  requests(async () => jsonResponse({ appearance: saved }));
  render(app()); await waitFor(() => expect(select()).toHaveValue("1"));
  saved = 2; fireEvent(window, new Event("focus"));
  await waitFor(() => expect(select()).toHaveValue("2"));
});

it("저장 실패 시 기존 모습을 유지하고 재선택할 수 있다", async () => {
  requests(async init => init?.method === "PUT" ? jsonResponse({}, 503) : jsonResponse({ appearance: 1 }));
  render(app()); await waitFor(() => expect(select()).toHaveValue("1"));
  fireEvent.change(select(), { target: { value: "0" } });
  await screen.findByText("저장하지 못했습니다. 다시 선택해 주세요.");
  expect(select()).toHaveValue("1"); expect(select()).toBeEnabled();
});

it("저장 중 중복 요청과 새 조회를 막는다", async () => {
  let finish!: (response: Response) => void;
  const request = requests(init => init?.method === "PUT" ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(jsonResponse({ appearance: 1 })));
  render(app()); await waitFor(() => expect(select()).toBeEnabled());
  fireEvent.change(select(), { target: { value: "0" } });
  fireEvent.change(select(), { target: { value: "2" } }); fireEvent(window, new Event("focus"));
  expect(select()).toBeDisabled();
  expect(request.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
  await act(async () => finish(jsonResponse({ appearance: 0 })));
  expect(select()).toHaveValue("0"); expect(select()).toBeEnabled();
});

it.each(["GET", "PUT"])("계정 전환 후 이전 계정의 늦은 %s 응답을 버린다", async method => {
  let finish!: (response: Response) => void;
  requests(init => {
    if (localStorage.getItem("token") === "a" && (init?.method || "GET") === method) return new Promise(resolve => { finish = resolve; });
    return Promise.resolve(jsonResponse({ appearance: localStorage.getItem("token") === "a" ? 1 : 2 }));
  });
  render(app());
  if (method === "PUT") { await waitFor(() => expect(select()).toBeEnabled()); fireEvent.change(select(), { target: { value: "0" } }); }
  localStorage.setItem("token", "b"); fireEvent(window, new Event("auth-changed"));
  await waitFor(() => expect(select()).toHaveValue("2"));
  await act(async () => finish(jsonResponse({ appearance: 0 })));
  expect(select()).toHaveValue("2");
  localStorage.removeItem("token"); fireEvent(window, new Event("auth-changed"));
  await waitFor(() => expect(select()).toHaveValue("3")); expect(select()).toBeDisabled();
});

it.each([undefined, -1, 4, "1", 1.5, true])("잘못된 서버 모습 %s는 적용하지 않고 재시도할 수 있다", async appearance => {
  let bad = true;
  requests(async () => jsonResponse({ appearance: bad ? appearance : 0 }));
  render(app()); await screen.findByRole("button", { name: "다시 불러오기" });
  expect(select()).toBeDisabled(); bad = false;
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  await waitFor(() => expect(select()).toHaveValue("0")); expect(select()).toBeEnabled();
});


it("비로그인·인증 확인 중에는 펫을 숨기고 로그인/로그아웃에 맞춰 표시한다", async () => {
  localStorage.clear(); requests(async () => jsonResponse({appearance:null}));
  render(app()); await screen.findByText("현재 에너지 2,000 P");
  fireEvent.click(screen.getByRole("button",{name:"화면 마스코트 다시 표시"}));
  expect(screen.queryByRole("region",{name:"화면 마스코트"})).not.toBeInTheDocument();
  localStorage.setItem("token","a");fireEvent(window,new Event("auth-changed"));
  await screen.findByRole("region",{name:"화면 마스코트"});
  localStorage.removeItem("token");fireEvent(window,new Event("auth-changed"));
  expect(screen.queryByRole("region",{name:"화면 마스코트"})).not.toBeInTheDocument();
});

it("로그인 확인 전과 만료된 로그인에서는 펫을 보여주지 않는다", async () => {
  let finish!:(r:Response)=>void;
  requests(()=>new Promise(resolve=>{finish=resolve;}));render(app());
  await screen.findByText("현재 에너지 2,000 P");
  expect(screen.queryByRole("region",{name:"화면 마스코트"})).not.toBeInTheDocument();
  await act(async()=>finish(jsonResponse({},401)));
  expect(screen.queryByRole("region",{name:"화면 마스코트"})).not.toBeInTheDocument();
});

it("로그인한 펫은 재조회·일시 오류에 유지하고 인증 만료 때 숨긴다", async () => {
  let status=200;
  requests(async()=>jsonResponse({appearance:null},status));render(app());
  await screen.findByRole("region",{name:"화면 마스코트"});
  status=503;fireEvent(window,new Event("focus"));
  expect(screen.getByRole("region",{name:"화면 마스코트"})).toBeVisible();
  await screen.findByRole("button",{name:"다시 불러오기"});
  expect(screen.getByRole("region",{name:"화면 마스코트"})).toBeVisible();
  status=401;fireEvent(window,new Event("focus"));
  await waitFor(()=>expect(screen.queryByRole("region",{name:"화면 마스코트"})).not.toBeInTheDocument());
});
