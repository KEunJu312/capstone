"use client";
import ActionButton from "@/app/components/ActionButton";


import { useCallback, useEffect, useRef, useState } from "react";
import { accountRequest } from "../lib/api";
import { useToast } from "./ToastContext";
import IssueBriefFields, { todayInKorea } from "./IssueBriefFields";
import IssueProposal from "./IssueProposal";
import IssueSubmissions from "./IssueSubmissions";
import IssueOutcomes from "./IssueOutcomes";

const labels = { EXPERIENCE: "직접 겪은 경험", EVIDENCE: "확인할 근거", ALTERNATIVE: "해결 대안", CONCERN: "우려·다른 의견" };
type Kind = keyof typeof labels;
type Brief = { success_criterion?: string; location: string; observed_on: string; affected: string; desired_change: string; revision: number };
type Contribution = { id: number; kind: Kind; content: string; observed_on: string | null; mine: boolean; can_delete: boolean };
type Workspace = { brief: Brief | null; can_edit: boolean; assistant_available?: boolean; can_contribute: boolean; counts: Record<Kind, number>; participant_count: number; total: number; items: Contribution[]; mine: Contribution[] };
const emptyBrief: Brief = { location: "", observed_on: "", affected: "", desired_change: "", revision: 0 };
const steps = { opinions: "의견 모으기", prepare: "제출 준비", submissions: "접수·답변", outcomes: "변화 확인" };
type Step = keyof typeof steps;

export default function IssueWorkspace({ postId, onProgressChange }: { postId: number; onProgressChange?: () => void }) {
  const { showToast, confirmAction } = useToast();
  const [data, setData] = useState<Workspace | null>(null);
  const [brief, setBrief] = useState<Brief>(emptyBrief);
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState<Kind>("EXPERIENCE");
  const [content, setContent] = useState("");
  const [observedOn, setObservedOn] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [proposalVersion, setProposalVersion] = useState(0);
  const [step, setStep] = useState<Step>("opinions");
  const [writingOpinion, setWritingOpinion] = useState(false);
  const activePanel = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  function selectStep(next: Step) {
    if (next === step) return;
    if (next !== "outcomes" && window.location.hash === "#issue-outcomes") window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    moveFocus.current = true; setStep(next);
  }
  useEffect(() => {
    const followLink = () => { if (window.location.hash === "#issue-outcomes") { moveFocus.current = true; setStep("outcomes"); } };
    followLink(); window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, []);
  useEffect(() => {
    if (moveFocus.current && activePanel.current) {
      moveFocus.current = false;
      activePanel.current.focus({ preventScroll: true });
      activePanel.current.parentElement?.scrollIntoView({ block: "start" });
    }
  }, [step, data]);
  const path = `/posts/${postId}/workspace`;
  const load = useCallback(() => accountRequest<Workspace>(`${path}?page=${page}`)
    .then(result => { setData(result); setError(""); })
    .catch((e: Error) => setError(e.message)), [path, page]);
  useEffect(() => { void load(); }, [load]);
  function selectKind(next: Kind) {
    setKind(next);
    const own = data?.mine.find(item => item.kind === next);
    setContent(own?.content || ""); setObservedOn(own?.observed_on || "");
  }

  async function mutate(action: () => Promise<unknown>, message: string, saved?: () => void) {
    setPending(true);
    try {
      await action(); saved?.(); setProposalVersion(value => value + 1); setEditing(false);
      showToast(message, "success"); await load();
    } catch (e) { showToast((e as Error).message, "error"); }
    finally { setPending(false); }
  }
  if (error && !data) return <section className="ui-panel"><p role="alert">{error}</p><ActionButton className="ui-button ui-button-secondary" onClick={load} type="submit" variant="secondary" label="다시 불러오기" /></section>;
  if (!data) return <section className="ui-panel" aria-busy="true">문제 해결 공간을 불러오는 중입니다.</section>;
  const BriefContainer = data.can_edit ? "details" : "section";
  return <section className="ui-panel account-form issue-workspace" aria-label="함께 만드는 지역 제안">
    <header className="issue-journey-heading"><div><h2>함께 만드는 지역 제안</h2>{step !== "prepare" && <p>이웃의 의견을 모으고, 용인시에 전달할 내용을 준비합니다.</p>}</div>
      {step === "opinions" && <ActionButton type="button" variant="primary" label="제출 준비하기" onClick={() => selectStep("prepare")} />}
    </header>
    <nav aria-label="문제 해결 순서"><ol className="issue-journey-steps">{(Object.entries(steps) as [Step, string][]).map(([key, label], index) => <li key={key}>
      <button type="button" aria-current={step === key ? "step" : undefined} aria-controls={`issue-${postId}-${key}`} onClick={() => selectStep(key)}><span className="issue-step-number" aria-hidden="true">{index + 1}</span>{label}</button>
    </li>)}</ol></nav>
    {error && <div role="alert"><p>{error}</p><ActionButton className="ui-button ui-button-secondary" onClick={load} type="submit" variant="secondary" label="다시 불러오기" /></div>}
    <div id={`issue-${postId}-prepare`} className="issue-flow-panel" hidden={step !== "prepare"} ref={step === "prepare" ? activePanel : null} tabIndex={-1} role="region" aria-label="제출 준비">
    <IssueProposal sourceVersion={proposalVersion} postId={postId} enabled={Boolean(data.brief)} canAssist={data.can_edit} assistantAvailable={data.assistant_available ?? false} onRecordSubmission={() => selectStep("submissions")} />
    </div>
    <div id={`issue-${postId}-opinions`} className="issue-flow-panel" hidden={step !== "opinions"} ref={step === "opinions" ? activePanel : null} tabIndex={-1} role="region" aria-label="의견 모으기">
      <div className="issue-panel-heading"><div><h3>이 문제에 대해 함께 이야기해요</h3><p>의견 {data.total}건 · 참여 계정 {data.participant_count}개</p></div>
      {data.can_contribute && <ActionButton type="button" className="ui-button ui-button-secondary" aria-expanded={writingOpinion} aria-controls={`issue-opinion-form-${postId}`} onClick={() => setWritingOpinion(value => !value)} variant="secondary" label={writingOpinion ? "의견 작성 닫기" : "의견 보태기"} />}</div>
      {data.total > 0 && <div className="issue-counts">{(Object.keys(labels) as Kind[]).filter(key => data.counts[key] > 0).map(key => <span className="ui-chip" key={key}>{labels[key]} {data.counts[key]}</span>)}</div>}
      {data.can_contribute ? <form id={`issue-opinion-form-${postId}`} hidden={!writingOpinion} className="issue-opinion-form" onSubmit={event => { event.preventDefault(); void mutate(() => accountRequest(`${path}/contributions/${kind}`, { method: "PUT", body: JSON.stringify({ content, observed_on: observedOn || null }) }), "의견을 저장했습니다.", () => { setContent(""); setObservedOn(""); setKind("EXPERIENCE"); setWritingOpinion(false); }); }}>
        <label>의견 종류<select disabled={pending} value={kind} onChange={e => selectKind(e.target.value as Kind)}>{(Object.keys(labels) as Kind[]).map(key => <option value={key} key={key}>{labels[key]}</option>)}</select></label>
        <label>의견 내용<textarea disabled={pending} rows={4} required maxLength={2000} value={content} onChange={e => setContent(e.target.value)} placeholder={kind === "EVIDENCE" ? "출처·자료명·관찰 내용을 적어 주세요. 사실 확인에 필요한 단서를 남겨 주세요." : "구체적인 상황과 생각을 적어 주세요. 개인정보는 적지 말아 주세요."} /></label>
        <label>확인 날짜{["EXPERIENCE", "EVIDENCE"].includes(kind) ? " (필수)" : " (선택)"}<input disabled={pending} type="date" max={todayInKorea()} required={["EXPERIENCE", "EVIDENCE"].includes(kind)} value={observedOn} onChange={e => setObservedOn(e.target.value)} /></label>
        <p className="ui-description">개인정보는 제외해 주세요. 같은 종류로 다시 저장하면 내 의견이 수정됩니다.</p>
        <ActionButton className="ui-button ui-button-primary" isDisabled={pending} type="submit" variant="primary" label="내 의견 저장" />
      </form> : <p>이 지역으로 인증하면 해결에 필요한 경험과 근거를 보탤 수 있습니다.</p>}
      <div className="issue-contributions">{data.items.length ? data.items.map(item => <article className="ui-product-card" key={item.id}>
        <div className="issue-counts"><strong>{labels[item.kind]}</strong><span>의견 #{item.id}{item.mine ? " · 내 의견" : ""}{item.observed_on ? ` · 확인일 ${item.observed_on}` : ""}</span></div>
        <p className="issue-content">{item.content}</p>
        <div className="issue-actions">{item.mine && <button type="button" className="account-text-link" disabled={pending} onClick={() => { setKind(item.kind); setContent(item.content); setObservedOn(item.observed_on || ""); setWritingOpinion(true); }}>의견 수정</button>}
        {item.can_delete && <button className="account-text-link" disabled={pending} onClick={async () => { if (await confirmAction("이 의견을 삭제하시겠습니까? 이미 내려받은 초안에서는 삭제되지 않습니다.", { danger: true })) void mutate(() => accountRequest(`${path}/contributions/${item.id}`, { method: "DELETE" }), "의견을 삭제했습니다."); }}>의견 삭제</button>}</div>
      </article>) : <p className="issue-empty">아직 모인 의견이 없습니다. 같은 문제를 겪었거나 해결 방법을 알고 있다면 보태 주세요.</p>}</div>
      {data.total > 20 && <nav aria-label="의견 페이지" className="issue-counts"><ActionButton className="ui-button ui-button-secondary" isDisabled={page === 1 || pending} onClick={() => setPage(page - 1)} type="submit" variant="secondary" label="이전" /><span>{page}페이지</span><ActionButton className="ui-button ui-button-secondary" isDisabled={page * 20 >= data.total || pending} onClick={() => setPage(page + 1)} type="submit" variant="secondary" label="다음" /></nav>}
    <BriefContainer className="account-separator issue-brief-section">
      {data.can_edit && <summary>원문에 보탠 문제 정보</summary>}
      <div className="ui-section-heading"><h3>문제 정보</h3>{data.can_edit && <button className="ui-button ui-button-secondary" disabled={pending} onClick={() => { setBrief(data.brief || emptyBrief); setEditing(!editing); }}>{editing ? "취소" : data.brief ? "문제 정보 수정" : "문제 정보 보완"}</button>}</div>
      {editing ? <form onSubmit={event => { event.preventDefault(); void mutate(() => accountRequest(`${path}/brief`, { method: "PUT", body: JSON.stringify(brief) }), "문제 정리를 저장했습니다."); }}>
        <IssueBriefFields value={brief} onChange={value => setBrief({ ...value, revision: brief.revision })} disabled={pending} />
        <ActionButton className="ui-button ui-button-primary" isDisabled={pending} type="submit" variant="primary" label="문제 정보 저장" />
      </form> : data.brief ? <dl className="issue-brief">
        <div><dt>장소</dt><dd>{data.brief.location}</dd></div><div><dt>발생·확인 날짜</dt><dd>{data.brief.observed_on}</dd></div>
        {data.brief.affected && <div><dt>영향받는 대상</dt><dd>{data.brief.affected}</dd></div>}{data.brief.desired_change && <div><dt>원하는 변화</dt><dd>{data.brief.desired_change}</dd></div>}
        {data.brief.success_criterion && <div><dt>해결 판단 기준</dt><dd>{data.brief.success_criterion}</dd></div>}
      </dl> : <p>아직 장소와 확인 날짜가 등록되지 않았어요.</p>}
    </BriefContainer>
    </div>
    <div id={`issue-${postId}-submissions`} className="issue-flow-panel" hidden={step !== "submissions"} ref={step === "submissions" ? activePanel : null} tabIndex={-1} role="region" aria-label="접수·답변">
    <IssueSubmissions postId={postId} onPrepare={() => selectStep("prepare")} onCheckOutcome={() => selectStep("outcomes")} />
    </div>
    <div id={`issue-${postId}-outcomes`} className="issue-flow-panel" hidden={step !== "outcomes"} ref={step === "outcomes" ? activePanel : null} tabIndex={-1} role="region" aria-label="변화 확인">
    <IssueOutcomes postId={postId} onChange={onProgressChange} />
    </div>
  </section>;
}
