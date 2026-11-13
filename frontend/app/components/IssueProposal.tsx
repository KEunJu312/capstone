"use client";
import ActionButton from "@/app/components/ActionButton";


import { useEffect, useState } from "react";
import { accountRequest } from "../lib/api";
import { formatApiDateTime } from "../lib/date-time";
import IssueSubmissionDraft, { type SubmissionDraft } from "./IssueSubmissionDraft";
import IssueDraftAssistant from "./IssueDraftAssistant";
type Source = { ref: string; label: string; kind: string; text: string; observed_on: string | null; updated_at: string };
type Candidate = { ref: string; label: string; text: string };
type Review = { candidate_ref: string; support_refs: string[]; concern_refs: string[]; question: string; resident_action: string; administration_request: string; volunteer_id: number | null };
type Decision = { selected_candidate_ref: string | null; selection_reason: string; assignee: string; due_on: string | null };
type Draft = { fingerprint: string; can_save?: boolean; saved_review?: { revision: number; stale: boolean; payload: (Decision & { reviews: Review[] }) | null } | null;
  submission?: SubmissionDraft;
  history?: { revision: number; editor_role: string; created_at: string; mine: boolean }[];
  document: { title: string; problem: string; location: string; observed_on: string; checks: string[]; sources: Source[]; candidates: Candidate[]; activities: { id: number; title: string; reward_points?: number }[] } };
const emptyDecision: Decision = { selected_candidate_ref: null, selection_reason: "", assignee: "", due_on: null };
const labels: Record<string, string> = { EXPERIENCE: "관찰·경험", EVIDENCE: "확인할 자료", ALTERNATIVE: "해결안", CONCERN: "우려·다른 의견" };

export default function IssueProposal({ postId, enabled, sourceVersion = 0, canAssist = false, assistantAvailable = false, onRecordSubmission }: { postId: number; enabled: boolean; sourceVersion?: number; canAssist?: boolean; assistantAvailable?: boolean; onRecordSubmission?: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const [active, setActive] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [decision, setDecision] = useState<Decision>(emptyDecision);
  const [revision, setRevision] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [submissionDirty, setSubmissionDirty] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [draftVersion, setDraftVersion] = useState(sourceVersion);
  const [reloadWarning, setReloadWarning] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty || submissionDirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, submissionDirty]);
  const [previousVersion, setPreviousVersion] = useState(sourceVersion);
  if (previousVersion !== sourceVersion) {
    setPreviousVersion(sourceVersion); setReviewed(false);
    setNotice("의견이 바뀌었습니다. 현재 입력은 유지되며, 초안을 다시 불러와 검토해야 저장할 수 있습니다.");
  }
  const path = `/posts/${postId}/workspace/proposal`;
  async function generate() {
    setPending(true); setError(""); setReviewed(false);
    try {
      const result = await accountRequest<Draft>(path);
      const saved = result.saved_review?.payload;
      setDraft(result); setReviews(Object.fromEntries((saved?.reviews || []).map(item => [item.candidate_ref, item])));
      setGeneration(value => value + 1); setSubmissionDirty(false); setDraftVersion(sourceVersion);
      setDecision(saved ? { selected_candidate_ref: saved.selected_candidate_ref, selection_reason: saved.selection_reason, assignee: saved.assignee, due_on: saved.due_on } : emptyDecision);
      setRevision(result.saved_review?.revision || 0); setDirty(false); setReloadWarning(false);
      setNotice(result.saved_review?.stale ? "원문 또는 공개 범위가 바뀌어 이전 검토본을 표시할 수 없습니다. 현재 자료로 다시 검토해 주세요. 저장 이력은 보존됩니다." : saved ? "저장된 공동 검토본을 불러왔습니다." : "");
      setActive(saved?.selected_candidate_ref || result.document.candidates[0]?.ref || "");
    } catch (e) { setError((e as Error).message); }
    finally { setPending(false); }
  }
  const review = reviews[active] || { candidate_ref: active, support_refs: [], concern_refs: [], question: "", resident_action: "", administration_request: "", volunteer_id: null };
  const selectedActivity = draft?.document.activities?.find(activity => activity.id === review.volunteer_id);
  function update(value: Review) { setReviews(previous => ({ ...previous, [active]: value })); setReviewed(false); setDirty(true); setNotice(""); }
  function updateDecision(value: Partial<Decision>) { setDecision(previous => ({ ...previous, ...value })); setReviewed(false); setDirty(true); setNotice(""); }
  function payload() { return { fingerprint: draft!.fingerprint, reviews: Object.values(reviews),
    ...(decision.selected_candidate_ref || decision.selection_reason || decision.assignee || decision.due_on ? decision : {}) }; }
  async function save() {
    if (!draft || !reviewed) return;
    setPending(true); setError("");
    try {
      const result = await accountRequest<{ revision: number }>(`${path}/review`, { method: "PUT", body: JSON.stringify({ ...payload(), revision }) });
      setRevision(result.revision); setDirty(false); setNotice(`공동 검토본 v${result.revision}을 저장했습니다. 다시 방문해 이어서 작성할 수 있습니다.`);
      setDraft(previous => previous && ({ ...previous, history: [{ revision: result.revision, editor_role: "저장 담당", created_at: new Date().toISOString(), mine: true }, ...(previous.history || [])].slice(0, 20) }));
    } catch (e) { setError((e as Error).message); setReviewed(false); }
    finally { setPending(false); }
  }
  function toggle(field: "support_refs" | "concern_refs", ref: string) {
    update({ ...review, [field]: review[field].includes(ref) ? review[field].filter(item => item !== ref) : [...review[field], ref] });
  }
  async function download() {
    if (!draft || !reviewed) return;
    setPending(true); setError("");
    try {
      const result = await accountRequest<{ text: string }>(`${path}/export`, { method: "POST", body: JSON.stringify(payload()) });
      const url = URL.createObjectURL(new Blob(["\uFEFF", result.text], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a"); link.href = url; link.download = `모여용_생활의견_${postId}_검토초안.txt`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError((e as Error).message); setReviewed(false); }
    finally { setPending(false); }
  }
  const ManualContainer = canAssist ? "details" : "div";
  const ReviewContainer = canAssist ? "div" : "details";
  return <section className="account-separator" aria-label="제안 검토">
    {!canAssist && <h3>용인시에 전달할 내용 준비</h3>}
    {canAssist && <IssueDraftAssistant key={postId} postId={postId} sourceVersion={sourceVersion} available={assistantAvailable} onRecordSubmission={onRecordSubmission} />}
    <ManualContainer className="proposal-review">
    {canAssist && <summary>공동 검토·실행 계획 (선택)</summary>}
    {!canAssist && <p>작성한 내용으로 제출용 문안을 만듭니다. 접수는 공식 사이트에서 진행합니다.</p>}
    <button className="ui-button ui-button-primary" disabled={pending || !enabled} onClick={() => dirty || submissionDirty ? setReloadWarning(true) : void generate()}>{pending ? "초안 불러오는 중…" : canAssist ? "공동 검토 불러오기" : draft ? "초안 다시 만들기" : "제출 초안 만들기"}</button>
    {!enabled && <p className="ui-description">문제 정보에 장소와 확인 날짜를 저장하면 공동 검토를 시작할 수 있습니다.</p>}
    {reloadWarning && <div className="issue-callout" role="alert"><p>저장하지 않은 입력이 있습니다. 다시 불러오면 현재 입력이 바뀝니다.</p><div className="issue-actions"><ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={() => setReloadWarning(false)} type="submit" variant="secondary" label="계속 작성" /><ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={generate} type="submit" variant="secondary" label="저장본 다시 불러오기" /></div></div>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!canAssist && draft?.submission && <IssueSubmissionDraft key={generation} postId={postId} fingerprint={draft.fingerprint} initial={draft.submission} stale={sourceVersion !== draftVersion} onEdit={() => setSubmissionDirty(true)} onRecordSubmission={onRecordSubmission} />}
    {draft && <ReviewContainer className="proposal-review">{!canAssist && <summary>공동 검토·실행 계획 (선택)</summary>}
      <div className="issue-callout"><strong>먼저 확인할 사항</strong>
        {draft.document.checks.length ? <ul>{draft.document.checks.map(item => <li key={item}>{item}</li>)}</ul> : <p>모든 종류의 의견이 등록되어 있지만, 정확성이나 합의가 확인된 것은 아닙니다.</p>}
      </div>
      <details><summary>문제 원문 확인</summary><p>{draft.document.location} · {draft.document.observed_on}</p><p className="issue-content">{draft.document.problem}</p></details>
      <h4>1. 해결안과 근거</h4>
      {draft.document.candidates.length ? <>
        <label>검토할 해결안<select value={active} disabled={pending} onChange={e => setActive(e.target.value)}>{draft.document.candidates.map((candidate, index) => <option key={candidate.ref} value={candidate.ref}>{index + 1}. {candidate.label}</option>)}</select></label>
        <p className="issue-content">{draft.document.candidates.find(candidate => candidate.ref === active)?.text}</p>
        <p>관련된 출처만 직접 연결해 주세요. 연결 자체가 사실 확인이나 합의를 뜻하지 않습니다.</p>
        {(["support_refs", "concern_refs"] as const).map(field => {
          const sources = draft.document.sources.filter(source => field === "support_refs" ? ["EXPERIENCE", "EVIDENCE"].includes(source.kind) : source.kind === "CONCERN");
          return <fieldset className="proposal-sources" key={field} disabled={pending}><legend>{field === "support_refs" ? "관련 경험·근거" : "검토할 우려"}</legend>
            {sources.length ? sources.map(source => <details key={source.ref}>
              <summary>{source.label} · {labels[source.kind]}</summary>
              <p className="issue-content">{source.text}</p><p>확인일 {source.observed_on || "미기재"} · 수정 {source.updated_at} UTC</p>
              <label className="account-checkbox"><input type="checkbox" checked={review[field].includes(source.ref)} onChange={() => toggle(field, source.ref)} />{source.label} 연결</label>
            </details>) : <p>등록된 자료가 없습니다.</p>}
            <p>{review[field].length ? `${review[field].length}건 연결` : "아직 연결하지 않았습니다."}</p>
          </fieldset>;
        })}
        <label>추가로 확인할 질문 (선택)<textarea rows={3} maxLength={1000} value={review.question} disabled={pending} onChange={e => update({ ...review, question: e.target.value })} placeholder="이 해결안을 판단하려면 무엇을 더 알아야 하나요?" /></label>
        <h4>2. 실행 계획</h4>
        <p>주민 활동과 행정 요청 중 필요한 내용을 적어 주세요. 두 가지를 함께 계획해도 됩니다. 의견·초안 작성에는 포인트가 지급되지 않습니다.</p>
        <label>주민이 할 일 (선택)<textarea rows={3} maxLength={1000} value={review.resident_action} disabled={pending} onChange={e => update({ ...review, resident_action: e.target.value })} placeholder="예: 공원 주변 정리 활동을 모집하고 발생 상황을 기록합니다." /></label>
        {Boolean(draft.document.activities?.length) ? <>
          <label>관련 봉사 활동 (선택)<select value={review.volunteer_id ?? ""} disabled={pending} onChange={e => update({ ...review, volunteer_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">연결하지 않음</option>{draft.document.activities.map(activity => <option key={activity.id} value={activity.id}>{activity.title}</option>)}
          </select></label>
          {review.volunteer_id && <a className="account-text-link" href={`/volunteers/detail?id=${review.volunteer_id}`} target="_blank" rel="noopener noreferrer">선택한 봉사 상세 보기 (새 창)</a>}
          {selectedActivity && <p>{selectedActivity.reward_points ? `활동 인증을 관리자가 승인하면 ${selectedActivity.reward_points.toLocaleString()}P가 지급됩니다.` : "이 활동은 포인트 지급 대상이 아닙니다."}</p>}
          <p>이 생활 문제에 연결된 봉사만 선택할 수 있습니다. 참여 신청은 봉사 상세에서 진행합니다.</p>
        </> : <p>이 생활 문제에 연결된 봉사 모집은 아직 없습니다.</p>}
        <label>행정기관에 요청할 일 (선택)<textarea rows={3} maxLength={1000} value={review.administration_request} disabled={pending} onChange={e => update({ ...review, administration_request: e.target.value })} placeholder="예: 수거함 설치 가능 여부와 관리 방안 검토를 요청합니다." /></label>
        <p>실행 전 담당·일정·필요한 허가와 안전 조건을 확인해 주세요. 행정 요청은 초안에만 반영되며 자동 제출되지 않습니다.</p>
      </> : <p>제안된 해결안이 없습니다. 의견에서 대안을 먼저 모아 주세요.</p>}
      {Boolean(draft.document.candidates.length) && <fieldset className="issue-decision" disabled={pending}>
        <legend>추진할 해결안과 역할</legend>
        <label>추진할 해결안<select aria-label="추진할 해결안" value={decision.selected_candidate_ref || ""} onChange={e => updateDecision({ selected_candidate_ref: e.target.value || null })}><option value="">아직 정하지 않았어요</option>{draft.document.candidates.map(c => <option key={c.ref} value={c.ref}>{c.text.slice(0, 80)}</option>)}</select></label>
        {decision.selected_candidate_ref && <label>선택 이유<textarea required rows={2} maxLength={1000} value={decision.selection_reason} onChange={e => updateDecision({ selection_reason: e.target.value })} placeholder="효과·실행 가능성과 남아 있는 우려를 함께 적어 주세요." /></label>}
        <div className="issue-field-grid"><label>담당 역할 (선택)<input maxLength={100} value={decision.assignee} onChange={e => updateDecision({ assignee: e.target.value })} placeholder="예: 주민 모임 진행자 (연락처 제외)" /></label><label>예정일 (선택)<input type="date" value={decision.due_on || ""} onChange={e => updateDecision({ due_on: e.target.value || null })} /></label></div>
        <p>작성자·관리자가 정리한 계획이며, 주민 전체의 합의나 기관 승인을 뜻하지 않습니다.</p>
      </fieldset>}
      <details><summary>모든 의견 원문 확인 ({draft.document.sources.length}건)</summary>{draft.document.sources.map(source => <article key={source.ref}><strong>{source.label} · {labels[source.kind]}</strong><p className="issue-content">{source.text}</p></article>)}</details>
      <h4>3. 저장하고 제출 준비</h4>
      <p>{draft.can_save ? `공동 검토본 ${revision ? `v${revision}` : "아직 저장 전"}${dirty ? " · 저장하지 않은 변경 있음" : ""}. 저장하면 다시 이어서 작성할 수 있어요.` : "작성자·관리자가 공동 검토본을 저장합니다. 나의 검토 내용은 파일로 내려받을 수 있어요."}</p>
      <label className="account-checkbox"><input type="checkbox" checked={reviewed} disabled={pending} onChange={e => setReviewed(e.target.checked)} />내용·출처 연결·개인정보를 검토했습니다.</label>
      <div className="issue-actions">{draft.can_save && <ActionButton className="ui-button ui-button-primary" isDisabled={!reviewed || pending || Boolean(decision.selected_candidate_ref && !decision.selection_reason.trim())} onClick={save} type="submit" variant="primary" label="공동 검토본 저장" />}<ActionButton className="ui-button ui-button-secondary" isDisabled={!reviewed || pending || Boolean(decision.selected_candidate_ref && !decision.selection_reason.trim())} onClick={download} type="submit" variant="secondary" label="검토 초안 내려받기 (.txt)" /></div>
      <div className="issue-callout"><strong>공식 제출은 직접 진행해 주세요</strong><p>여기서 저장하거나 내려받아도 용인시에 접수되지 않습니다. 개인정보를 확인하고, 요청 성격에 맞는 접수 경로를 선택해 주세요.</p><a href="https://yongin.go.kr/citizen/index.do" target="_blank" rel="noopener noreferrer">용인시 시민참여 안내 (새 창)</a></div>
      {Boolean(draft.history?.length) && <details><summary>저장 이력 (최근 20개)</summary><ul>{draft.history!.map(item => <li key={item.revision}>v{item.revision} · {item.mine ? "내가 저장" : item.editor_role} · {formatApiDateTime(item.created_at)}</li>)}</ul></details>}
    </ReviewContainer>}
    </ManualContainer>
  </section>;
}
