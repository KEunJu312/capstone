"use client";
import ActionButton from "@/app/components/ActionButton";

import { useCallback, useEffect, useState } from "react";
import { accountRequest } from "../lib/api";
import { todayInKorea } from "./IssueBriefFields";
const stages = { SUBMITTED: "기관에 제출", RESPONDED: "기관 답변 기록", FOLLOW_UP: "추가 조치 기록" };
type Stage = keyof typeof stages;
type RecordItem = { id: number; stage: Stage; agency: string; recorded_on: string; summary: string };
type Data = { can_edit: boolean; total: number; items: RecordItem[] };
export default function IssueSubmissions({ postId, onPrepare, onCheckOutcome }: { postId: number; onPrepare?: () => void; onCheckOutcome?: () => void }) {
  const [data, setData] = useState<Data | null>(null), [page, setPage] = useState(1);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [pending, setPending] = useState(false);
  const [form, setForm] = useState({stage: "SUBMITTED" as Stage, agency: "", recorded_on: "", summary: ""});
  const load = useCallback(() => accountRequest<Data>(`/posts/${postId}/workspace/submissions?page=${page}`)
    .then(result => { setData(result); setError(""); })
    .catch((e: Error) => setError(e.message)), [postId, page]);
  useEffect(() => { void load(); }, [load]);
  return <section className="account-separator" aria-label="기관 제출·답변 기록"><h3>접수한 내용과 답변을 남겨 주세요</h3><p>공식 창구에 직접 접수했거나 답변을 받은 뒤 기록합니다. 아래 내용은 작성자가 남긴 기록이며, 기관의 자동 조회 결과가 아닙니다.</p>
    {error && <div role="alert"><p>{error}</p><ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={load} type="submit" variant="secondary" label="기록 다시 불러오기" /></div>}{notice && <p role="status">{notice}</p>}
    {data?.can_edit && <form className="account-form" onSubmit={async e => { e.preventDefault(); setPending(true); setError(""); setNotice(""); try {
      await accountRequest(`/posts/${postId}/workspace/submissions`, {method: "POST", body: JSON.stringify(form)}); setNotice("모여용에 진행 기록을 저장했습니다."); setForm({...form, summary:""}); if (page !== 1) setPage(1); else await load();
    } catch (e) { setError((e as Error).message); } finally { setPending(false); } }}><fieldset disabled={pending}><legend>직접 확인한 진행 내용</legend>
      <label>단계<select value={form.stage} onChange={e => setForm({...form, stage:e.target.value as Stage})}>{Object.entries(stages).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <div className="issue-field-grid"><label>기관·부서<input required maxLength={100} value={form.agency} onChange={e => setForm({...form, agency:e.target.value})} placeholder="예: 용인시 담당 부서" /></label>
      <label>확인 날짜<input required type="date" max={todayInKorea()} value={form.recorded_on} onChange={e => setForm({...form, recorded_on:e.target.value})} /></label>
      </div>
      <label>요약<textarea required maxLength={2000} rows={3} value={form.summary} onChange={e => setForm({...form, summary:e.target.value})} /></label>
      <p className="ui-description">이 기록은 다른 주민에게도 보입니다. 접수번호·연락처·담당자 실명은 제외해 주세요.</p>
      <ActionButton className="ui-button ui-button-primary" type="submit" variant="primary" label="진행 기록 저장" />
    </fieldset></form>}
    {data && data.total === 0 && <div className="issue-empty"><p>아직 접수·답변 기록이 없습니다.</p>{onPrepare && <button type="button" className="account-text-link" onClick={onPrepare}>제출할 내용부터 준비하기</button>}</div>}
    {data?.items?.map(row => <article className="ui-product-card" key={row.id}><strong>{stages[row.stage]} · {row.agency}</strong><p>{row.recorded_on}</p><p className="issue-content">{row.summary}</p></article>)}
    {data && data.total > 20 && <nav className="issue-actions" aria-label="기관 기록 페이지"><ActionButton className="ui-button ui-button-secondary" isDisabled={page === 1 || pending} onClick={() => setPage(page-1)} type="submit" variant="secondary" label="이전" /><span>{page}페이지</span><ActionButton className="ui-button ui-button-secondary" isDisabled={page*20 >= data.total || pending} onClick={() => setPage(page+1)} type="submit" variant="secondary" label="다음" /></nav>}
    {data && data.total > 0 && onCheckOutcome && <div className="issue-next-action"><div><h4>실제로 달라진 점이 있나요?</h4><p>답변 이후의 변화와 재발 여부도 함께 확인해요.</p></div><ActionButton type="button" className="ui-button ui-button-primary" onClick={onCheckOutcome} variant="primary" label="변화 확인하기" /></div>}
  </section>;
}
