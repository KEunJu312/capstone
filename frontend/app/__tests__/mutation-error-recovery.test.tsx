import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import AdminDashboardPage from "../admin/page";
import CertificationReview from "../admin/certifications/page";
import MyPage from "../mypage/page";
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from "../testUtils";

jest.mock("next/navigation", () => ({useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn()}));
jest.mock("../components/AdminOperations", () => ({ __esModule: true, default: () => null }));
beforeEach(() => {localStorage.clear();jest.clearAllMocks();configureNavigation();setUserToken();});
afterEach(() => jest.restoreAllMocks());
const failures = ["network", "html", "validation"] as const;
function failed(kind: typeof failures[number]): Response {
  if (kind === "network") throw new TypeError("Failed to fetch");
  if (kind === "html") return {...jsonResponse({}, 503), json: async () => {throw new SyntaxError("Unexpected token <");}} as Response;
  return jsonResponse({detail: [{type:"value_error",loc:["body"],msg:"invalid"}]}, 422);
}
async function confirm(name = "확인") {fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", {name}));}

it.each(failures)("신고 처리 %s 오류를 안내하고 목록을 유지하며 재시도한다", async failure => {
  let recovered = false;
  let mutations = 0;
  jest.spyOn(globalThis,"fetch").mockImplementation(async (input,init) => {
    if (String(input).endsWith("/users/me")) return jsonResponse({is_admin:true});
    if (init?.method === "PATCH") { mutations++; return recovered ? jsonResponse({}) : failed(failure); }
    return jsonResponse(String(input).endsWith("/stats") ? {stats:{total_posts:1},recent_issues:[]} : [{report_id:1,reason:"검토",created_at:"2026-11-04T00:00:00Z",post:{id:1,title:"신고 대상",content:"본문"}}]);
  });
  renderWithToast(<AdminDashboardPage/>);
  const button = await screen.findByRole("button",{name:"내역 반려"});
  fireEvent.click(button);expect(button).toBeDisabled();await confirm();await confirm();
  expect(await screen.findByRole("alert")).toHaveTextContent(failure==="network"?"결과를 확인하지 못했습니다":failure==="html"?"서버 오류":"입력 내용");
  expect(screen.getByText("신고 대상")).toBeInTheDocument();await waitFor(()=>expect(button).not.toBeDisabled());
  recovered=true;fireEvent.click(button);await confirm();await confirm();
  expect(await screen.findByText("성공적으로 반려 처리되었습니다.")).toBeInTheDocument();expect(mutations).toBe(2);
});

describe.each(failures)("활동 쓰기 %s", failure => {
  it.each(["cancel","complete","certify","approve","reject"])("%s 오류를 안전하게 표시한다", async action => {
    let recovered=false;
    const spy=jest.spyOn(globalThis,"fetch").mockImplementation(async(input,init)=>{
      if(init?.method && init.method!=="GET")return recovered?jsonResponse({}):failed(failure);
      const url=String(input);
      if(url.endsWith("/users/me"))return jsonResponse({id:7,nickname:"관리자",is_admin:true,total_point:100});
      if(url.endsWith("/applications"))return jsonResponse([{application_id:1,volunteer_id:5,title:"신청 활동",start_date:"2026-01-01",end_date:"2099-12-31",activity_type:"OFFICIAL",cert_can_submit:true,cert_deadline:"2099-12-31T00:00:00Z"}]);
      if(url.endsWith("/hosted-volunteers"))return jsonResponse([{id:6,title:"주최 활동",start_date:"2026-01-01",end_date:"2099-12-31",status:"RECRUITING",capacity:10,activity_type:"OFFICIAL"}]);
      if(url.includes("/users/admin/certifications"))return jsonResponse([{cert_id:1,revision:1,is_report:true,volunteer_title:"확인할 활동",content:"인증 내용",created_at:"2026-01-01"}]);
      return jsonResponse([]);
    });
    renderWithToast(["approve","reject"].includes(action)?<CertificationReview/>:<MyPage/>);
    if(["approve","reject"].includes(action))await screen.findByText("확인할 활동");
    else await screen.findByRole("button",{name:/나의 봉사/});
    if(["cancel","complete","certify"].includes(action))fireEvent.click(screen.getByRole("button",{name:/나의 봉사/}));
    async function submit(){
      if(action==="cancel"){fireEvent.click(screen.getByRole("button",{name:"신청 취소"}));await confirm();}
      if(action==="complete"){fireEvent.click(screen.getByRole("button",{name:"마감 처리"}));await confirm("마감하기");}
      if(action==="certify"){
        if(!screen.queryByPlaceholderText("활동 내용과 결과를 적어 주세요. 보고서 파일에 작성했다면 비워둘 수 있습니다."))fireEvent.click(screen.getByRole("button",{name:"활동 인증하기"}));
        fireEvent.change(screen.getByPlaceholderText("활동 내용과 결과를 적어 주세요. 보고서 파일에 작성했다면 비워둘 수 있습니다."),{target:{value:"보존할 활동 소감"}});
        fireEvent.click(screen.getByRole("button",{name:"보고서 제출"}));
      }
      if(action==="approve"){fireEvent.click(screen.getByRole("button",{name:/승인하기/}));await confirm();}
      if(action==="reject"){
        if(!screen.queryByRole('dialog',{name:'반려 사유'}))fireEvent.click(screen.getByRole("button",{name:"반려하기"}));
        fireEvent.change(screen.getByRole('combobox',{name:'반려 사유 선택'}),{target:{value:'활동 내용 확인이 어렵습니다.'}});
        fireEvent.click(screen.getByRole('button',{name:'반려 확정'}));
      }
    }
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(failure==="network"?"서버":failure==="html"?"서버 오류":"입력 내용");
    if(action==="certify")expect(screen.getByPlaceholderText("활동 내용과 결과를 적어 주세요. 보고서 파일에 작성했다면 비워둘 수 있습니다.")).toHaveValue("보존할 활동 소감");
    recovered=true;await submit();
    await waitFor(()=>expect(spy.mock.calls.filter(([,init])=>init?.method&&init.method!=="GET")).toHaveLength(2));
    await waitFor(()=>expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
