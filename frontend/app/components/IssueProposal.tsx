"use client";

import { useState } from "react";
import { accountRequest } from "../lib/api";
type Source = { ref: string; label: string; kind: string; text: string; observed_on: string | null; updated_at: string };
type Candidate = { ref: string; label: string; text: string };
type Review = { candidate_ref: string; support_refs: string[]; concern_refs: string[]; question: string; resident_action: string; administration_request: string; volunteer_id: number | null };
type Draft = { fingerprint: string; document: { title: string; problem: string; location: string; observed_on: string; checks: string[]; sources: Source[]; candidates: Candidate[]; activities: { id: number; title: string; reward_points?: number }[] } };
const labels: Record<string, string> = { EXPERIENCE: "관찰·경험", EVIDENCE: "확인할 자료", ALTERNATIVE: "해결안", CONCERN: "우려·다른 의견" };

export default function IssueProposal({ postId, enabled }: { postId: number; enabled: boolean }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const [active, setActive] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const path = `/posts/${postId}/workspace/proposal`;
  async function generate() {
    setPending(true); setError(""); setReviewed(false);
    try {
      const result = await accountRequest<Draft>(path);
      setDraft(result); setReviews({}); setActive(result.document.candidates[0]?.ref || "");
    } catch (e) { setError((e as Error).message); }
    finally { setPending(false); }
  }
  const review = reviews[active] || { candidate_ref: active, support_refs: [], concern_refs: [], question: "", resident_action: "", administration_request: "", volunteer_id: null };
  const selectedActivity = draft?.document.activities?.find(activity => activity.id === review.volunteer_id);
  function update(value: Review) { setReviews(previous => ({ ...previous, [active]: value })); setReviewed(false); }
  function toggle(field: "support_refs" | "concern_refs", ref: string) {
    update({ ...review, [field]: review[field].includes(ref) ? review[field].filter(item => item !== ref) : [...review[field], ref] });
  }
  async function download() {
    if (!draft || !reviewed) return;
    setPending(true); setError("");
    try {
      const result = await accountRequest<{ text: string }>(`${path}/export`, { method: "POST", body: JSON.stringify({ fingerprint: draft.fingerprint, reviews: Object.values(reviews) }) });
      const url = URL.createObjectURL(new Blob(["\uFEFF", result.text], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a"); link.href = url; link.download = `모여용_생활의견_${postId}_검토초안.txt`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError((e as Error).message); setReviewed(false); }
    finally { setPending(false); }
  }
  return <section className="account-separator" aria-label="제안 검토">
    <h3>제안 초안</h3>
    <p>경험·자료와 해결안의 관계를 검토합니다. 용인시 공식 민원이 아니며 자동 제출되지 않습니다.</p>
    <button className="seed-button seed-button-primary" disabled={pending || !enabled} onClick={generate}>{draft ? "초안 다시 만들기" : "제안 초안 만들기"}</button>
    {error && <p role="alert">{error}</p>}
    {draft && <div className="proposal-review">
      <div className="issue-callout"><strong>먼저 확인할 사항</strong>
        {draft.document.checks.length ? <ul>{draft.document.checks.map(item => <li key={item}>{item}</li>)}</ul> : <p>모든 종류의 의견이 등록되어 있지만, 정확성이나 합의가 확인된 것은 아닙니다.</p>}
      </div>
      <details><summary>문제 원문 확인</summary><p>{draft.document.location} · {draft.document.observed_on}</p><p className="issue-content">{draft.document.problem}</p></details>
      <h4>해결안별 검토</h4>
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
        <h4>실행 방향</h4>
        <p>주민 활동과 행정 요청 중 필요한 내용을 적어 주세요. 두 가지를 함께 계획해도 됩니다. 의견·초안 작성에는 포인트가 지급되지 않습니다.</p>
        <label>주민이 할 일 (선택)<textarea rows={3} maxLength={1000} value={review.resident_action} disabled={pending} onChange={e => update({ ...review, resident_action: e.target.value, volunteer_id: e.target.value.trim() ? review.volunteer_id : null })} placeholder="예: 공원 주변 정리 활동을 모집하고 발생 상황을 기록합니다." /></label>
        {Boolean(draft.document.activities?.length) ? <>
          <label>관련 봉사 활동 (선택)<select value={review.volunteer_id ?? ""} disabled={pending || !review.resident_action.trim()} onChange={e => update({ ...review, volunteer_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">연결하지 않음</option>{draft.document.activities.map(activity => <option key={activity.id} value={activity.id}>{activity.title}</option>)}
          </select></label>
          {review.volunteer_id && <a className="account-text-link" href={`/volunteers/detail?id=${review.volunteer_id}`} target="_blank" rel="noopener noreferrer">선택한 봉사 상세 보기 (새 창)</a>}
          {selectedActivity && <p>{selectedActivity.reward_points ? `활동 인증을 관리자가 승인하면 ${selectedActivity.reward_points.toLocaleString()}P가 지급됩니다.` : "이 활동은 포인트 지급 대상이 아닙니다."}</p>}
          <p>이 생활 문제에 연결된 봉사만 선택할 수 있습니다. 참여 신청은 봉사 상세에서 진행합니다.</p>
        </> : <p>이 생활 문제에 연결된 봉사 모집은 아직 없습니다.</p>}
        <label>행정기관에 요청할 일 (선택)<textarea rows={3} maxLength={1000} value={review.administration_request} disabled={pending} onChange={e => update({ ...review, administration_request: e.target.value })} placeholder="예: 수거함 설치 가능 여부와 관리 방안 검토를 요청합니다." /></label>
        <p>실행 전 담당·일정·필요한 허가와 안전 조건을 확인해 주세요. 행정 요청은 초안에만 반영되며 자동 제출되지 않습니다.</p>
      </> : <p>제안된 해결안이 없습니다. 의견에서 대안을 먼저 모아 주세요.</p>}
      <details><summary>모든 의견 원문 확인 ({draft.document.sources.length}건)</summary>{draft.document.sources.map(source => <article key={source.ref}><strong>{source.label} · {labels[source.kind]}</strong><p className="issue-content">{source.text}</p></article>)}</details>
      <p>검토 내용은 내려받는 파일에만 반영됩니다. 새로 만들면 연결과 질문이 초기화됩니다.</p>
      <label className="account-checkbox"><input type="checkbox" checked={reviewed} disabled={pending} onChange={e => setReviewed(e.target.checked)} />내용·출처 연결·개인정보를 검토했습니다.</label>
      <button className="seed-button seed-button-secondary" disabled={!reviewed || pending} onClick={download}>검토 초안 내려받기 (.txt)</button>
    </div>}
  </section>;
}
