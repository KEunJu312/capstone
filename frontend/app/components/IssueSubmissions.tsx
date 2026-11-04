"use client";
import { useCallback, useEffect, useState } from "react";
import { accountRequest } from "../lib/api";
import { todayInKorea } from "./IssueBriefFields";
const stages = { SUBMITTED: "기관에 제출", RESPONDED: "기관 답변 기록", FOLLOW_UP: "추가 조치 기록" };
type Stage = keyof typeof stages;
type RecordItem = { id: number; stage: Stage; agency: string; recorded_on: string; summary: string };
type Data = { can_edit: boolean; total: number; items: RecordItem[] };
export default function IssueSubmissions({ postId }: { postId: number }) {
  const [data, setData] = useState<Data | null>(null), [page, setPage] = useState(1);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [pending, setPending] = useState(false);
  const [form, setForm] = useState({stage: "SUBMITTED" as Stage, agency: "", recorded_on: "", summary: ""});
  const load = useCallback(() => accountRequest<Data>(`/posts/${postId}/workspace/submissions?page=${page}`)
    .then(result => { setData(result); setError(""); })
    .catch((e: Error) => setError(e.message)), [postId, page]);
  useEffect(() => { void load(); }, [load]);
  return <details className="account-separator"><summary>기관 제출·답변 기록</summary><p>직접 제출하거나 받은 답변을 남겨 주세요. 자동 접수나 기관의 공식 확인을 뜻하지 않아요. 접수번호·연락처 등 개인정보는 제외해 주세요.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {data?.can_edit && <form className="account-form" onSubmit={async e => { e.preventDefault(); setPending(true); setError(""); try {
      await accountRequest(`/posts/${postId}/workspace/submissions`, {method: "POST", body: JSON.stringify(form)}); setNotice("기관 관련 기록을 저장했어요."); setForm({...form, summary:""}); await load();
    } catch (e) { setError((e as Error).message); } finally { setPending(false); } }}><fieldset disabled={pending}><legend>직접 확인한 진행 내용</legend>
      <label>단계<select value={form.stage} onChange={e => setForm({...form, stage:e.target.value as Stage})}>{Object.entries(stages).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>기관·부서<input required maxLength={100} value={form.agency} onChange={e => setForm({...form, agency:e.target.value})} /></label>
      <label>확인 날짜<input required type="date" max={todayInKorea()} value={form.recorded_on} onChange={e => setForm({...form, recorded_on:e.target.value})} /></label>
      <label>요약<textarea required maxLength={2000} rows={3} value={form.summary} onChange={e => setForm({...form, summary:e.target.value})} /></label>
      <button className="seed-button seed-button-primary">진행 기록 저장</button>
    </fieldset></form>}
    {data?.items?.map(row => <article className="seed-product-card" key={row.id}><strong>{stages[row.stage]} · {row.agency}</strong><p>{row.recorded_on}</p><p className="issue-content">{row.summary}</p></article>)}
    {data && data.total === 0 && <p>아직 제출·답변 기록이 없어요.</p>}
    {data && data.total > 20 && <nav aria-label="기관 기록 페이지"><button disabled={page === 1 || pending} onClick={() => setPage(page-1)}>이전</button><span>{page}페이지</span><button disabled={page*20 >= data.total || pending} onClick={() => setPage(page+1)}>다음</button></nav>}
  </details>;
}
