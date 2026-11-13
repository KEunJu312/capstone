"use client";
import ActionButton from "@/app/components/ActionButton";


import { useCallback, useEffect, useState } from "react";
import { externalLink } from "../lib/safe-links";
import { accountRequest } from "../lib/api";
import { todayInKorea } from "./IssueBriefFields";

const results = { IMPROVED: "개선됨", PARTIAL: "일부 개선", UNRESOLVED: "아직 미해결", RECURRED: "다시 발생" };
type Result = keyof typeof results;
type Check = { id?: number; review_status?: string; review_note?: string; result: Result; content: string; observed_on: string; mine: boolean };
type Outcome = { volunteer_id?: number; evidence_url?: string; id: number; result: Result; action: string; before: string; after: string; observed_on: string; next_check_on: string | null; can_check: boolean; check_count?: number; checks: Check[] };
type Data = { can_review?: boolean; reminder_opt_in?: boolean; activities?: {id: number; title: string; approved_count: number}[]; can_edit: boolean; total: number; items: Outcome[] };
const empty = { result: "UNRESOLVED" as Result, action: "", before: "", after: "", observed_on: "", next_check_on: "", volunteer_id: "", evidence_url: "" };

export default function IssueOutcomes({ postId, onChange }: { postId: number; onChange?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(empty);
  const [checking, setChecking] = useState<number | null>(null);
  const [check, setCheck] = useState({ result: "IMPROVED" as Result, content: "", observed_on: "" });
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const path = `/posts/${postId}/workspace/outcomes`;
  const load = useCallback(() => accountRequest<Data>(`${path}?page=${page}`)
    .then(result => { setData(result); setError(""); })
    .catch((e: Error) => setError(e.message)), [path, page]);
  useEffect(() => { void load(); }, [load]);
  async function submit(isCheck: boolean) {
    setPending(true); setError(""); setNotice("");
    try {
      await accountRequest(isCheck ? `${path}/${checking}/check` : path, { method: isCheck ? "PUT" : "POST",
        body: JSON.stringify(isCheck ? check : { ...form, next_check_on: form.next_check_on || null, volunteer_id: form.volunteer_id ? Number(form.volunteer_id) : null, evidence_url: form.evidence_url || null }) });
      setEditing(false); setChecking(null); setForm(empty);
      setNotice("관찰 기록을 저장했습니다. 새 결과와 미개선·재발 기록은 해결 상태를 다시 확인하게 합니다.");
      if (page !== 1) setPage(1); else await load();
      onChange?.();
    } catch (e) { setError((e as Error).message); }
    finally { setPending(false); }
  }
  return <section id="issue-outcomes" className="account-separator issue-outcomes" aria-label="활동 후 변화 확인">
    <div className="issue-panel-heading"><div><h3>문제가 실제로 나아졌나요?</h3><p>주민 활동이나 기관 조치 뒤, 같은 장소의 변화를 확인합니다.</p></div>
      {data?.can_edit && <ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={() => setEditing(!editing)} type="submit" variant="secondary" label={editing ? "결과 작성 닫기" : "변화 기록하기"} />}</div>
    <p>전후 관찰과 다른 참여자의 재확인 후 관리자가 해결 상태를 변경합니다. 기록은 참여자의 관찰이며 기관의 공식 검증이 아닙니다.</p>
    {error && <div role="alert"><p>{error}</p><ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={load} type="submit" variant="secondary" label="결과 다시 불러오기" /></div>}
    {notice && <p role="status">{notice}</p>}
    {data && <label className="account-checkbox"><input type="checkbox" disabled={pending} checked={Boolean(data.reminder_opt_in)} onChange={async e => {
      const enabled = e.target.checked; setPending(true); setError("");
      try { await accountRequest(`/posts/${postId}/workspace/reminder`, { method: "PUT", body: JSON.stringify({enabled}) }); setNotice(enabled ? "스크랩하고 재확인 알림을 켰어요. 예정일에 사이트 알림으로 안내해요." : "재확인 알림을 껐어요."); await load(); }
      catch (e) { setError((e as Error).message); } finally { setPending(false); }
    }} /> 예정일에 재확인 알림 받기 (선택)</label>}
    {editing && <form className="issue-result-form" onSubmit={e => { e.preventDefault(); void submit(false); }}>
      <fieldset disabled={pending}><legend>변화 기록</legend>
        <label>수행한 조치<textarea required maxLength={2000} rows={2} value={form.action} onChange={e => setForm({ ...form, action: e.target.value })} placeholder="예: 공원 입구를 정리하고 수거 주기를 확인했어요." /></label>
        <label>조치 전 관찰<textarea required maxLength={2000} rows={2} value={form.before} onChange={e => setForm({ ...form, before: e.target.value })} placeholder="같은 장소·관찰 기준으로 적어 주세요. 개인정보는 제외해 주세요." /></label>
        <label>조치 후 관찰<textarea required maxLength={2000} rows={2} value={form.after} onChange={e => setForm({ ...form, after: e.target.value })} placeholder="무엇이 달라졌고, 어떤 문제가 남았나요?" /></label>
        <label>연결된 활동 (선택)<select value={form.volunteer_id} onChange={e => setForm({...form, volunteer_id:e.target.value})}><option value="">직접 기록 · 연결 없음</option>{data?.activities?.map(v => <option key={v.id} value={v.id}>{v.title} · 승인된 인증 {v.approved_count}건</option>)}</select></label>
        <label>공개 증빙 자료 링크 (선택)<input type="url" maxLength={2000} value={form.evidence_url} onChange={e => setForm({...form, evidence_url:e.target.value})} placeholder="https://... (개인정보가 없는 공개 자료)" /></label>
        <label>현재 결과<select value={form.result} onChange={e => setForm({ ...form, result: e.target.value as Result })}>{Object.entries(results).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <div className="issue-field-grid"><label>결과 확인일<input required type="date" max={todayInKorea()} value={form.observed_on} onChange={e => setForm({ ...form, observed_on: e.target.value })} /></label><label>다음 확인 예정일 (선택)<input type="date" min={form.observed_on || undefined} value={form.next_check_on} onChange={e => setForm({ ...form, next_check_on: e.target.value })} /></label></div>
        <ActionButton className="ui-button ui-button-primary" type="submit" variant="primary" label="결과 기록 저장" />
      </fieldset>
    </form>}
    <div className="issue-contributions">{data?.items?.length ? data.items.map(row => <article key={row.id} className="ui-product-card">
      <div className="issue-counts"><strong>{results[row.result]}</strong><span>확인일 {row.observed_on}</span></div>
      <p className="issue-content">{row.action}</p><dl className="issue-brief"><div><dt>조치 전</dt><dd>{row.before}</dd></div><div><dt>조치 후</dt><dd>{row.after}</dd></div></dl>
      {row.next_check_on && <p>다음 확인 예정: {row.next_check_on} · 알림을 켠 참여자에게 사이트 알림으로 안내해요.</p>}
      {row.volunteer_id && <p>연결 활동 #{row.volunteer_id} · {data.activities?.find(v => v.id === row.volunteer_id)?.title || "활동 기록"}</p>}
      {row.evidence_url && externalLink(row.evidence_url) && <a className="account-text-link" href={externalLink(row.evidence_url)!} target="_blank" rel="noopener noreferrer">등록된 공개 증빙 보기 (외부 사이트)</a>}
      <p>재확인 기록 {row.check_count ?? row.checks.length}건 · 주민 전체의 의견을 대표하지 않습니다.</p>
      {row.check_count !== undefined && row.check_count > row.checks.length && <p>최근 재확인과 내 기록을 표시합니다. 해결 판단에는 표시되지 않은 재확인도 포함됩니다.</p>}
      {row.checks.map((item, index) => <div className="issue-check" key={index}><strong>{item.mine ? "내 재확인" : "참여자 재확인"} · {results[item.result]}</strong><p className="issue-content">{item.content}</p><p>{item.observed_on}</p>{item.review_status && <p>운영 검토: {item.review_status === "DISMISSED" ? "해결 판단에서 제외" : "현장 재확인 필요"} · {item.review_note}</p>}
        {data.can_review && item.id && !item.mine && item.result !== "IMPROVED" && <form onSubmit={async e => {
          e.preventDefault(); const values = new FormData(e.currentTarget); setPending(true); setError("");
          try { await accountRequest(`/posts/${postId}/workspace/checks/${item.id}/review`, {method:"PUT", body:JSON.stringify({status:values.get("status"), note:values.get("note")})}); await load(); onChange?.(); }
          catch (e) { setError((e as Error).message); } finally { setPending(false); }
        }}><fieldset disabled={pending}><legend>이견 검토 (원문은 보존됩니다)</legend><label>판단<select name="status"><option value="CONFIRMED">현장 재확인 필요</option><option value="DISMISSED">근거를 확인하고 해결 판단에서 제외</option></select></label><label>검토 근거<input name="note" required minLength={5} maxLength={1000} /></label><ActionButton className="ui-button ui-button-secondary" type="submit" variant="secondary" label="검토 저장" /></fieldset></form>}
      </div>)}
      {row.can_check && <ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={() => {
        setChecking(checking === row.id ? null : row.id);
        const mine = row.checks.find(c => c.mine);
        setCheck(mine ? { result: mine.result, content: mine.content, observed_on: mine.observed_on } : { result: "IMPROVED", content: "", observed_on: "" });
      }} type="submit" variant="secondary" label={checking === row.id ? "재확인 닫기" : "현장 재확인 남기기"} />}
      {checking === row.id && <form onSubmit={e => { e.preventDefault(); void submit(true); }}><fieldset disabled={pending}><legend>직접 확인한 내용을 적어 주세요</legend>
        <label>재확인 결과<select value={check.result} onChange={e => setCheck({ ...check, result: e.target.value as Result })}>{Object.entries(results).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>재확인 내용<textarea required maxLength={2000} rows={3} value={check.content} onChange={e => setCheck({ ...check, content: e.target.value })} /></label>
        <label>재확인 날짜<input required type="date" min={row.observed_on} max={todayInKorea()} value={check.observed_on} onChange={e => setCheck({ ...check, observed_on: e.target.value })} /></label>
        <p>계정당 한 건이며 다시 저장하면 내 재확인 내용이 수정됩니다. 포인트는 지급되지 않습니다.</p><ActionButton className="ui-button ui-button-primary" type="submit" variant="primary" label="재확인 저장" />
      </fieldset></form>}
    </article>) : <p>아직 활동 후 기록이 없어요. 실행 후 같은 장소의 변화를 남겨 주세요.</p>}</div>
    {Boolean(data && data.total > 20) && <nav className="issue-actions" aria-label="결과 페이지"><ActionButton className="ui-button ui-button-secondary" isDisabled={page === 1 || pending} onClick={() => setPage(page - 1)} type="submit" variant="secondary" label="이전 결과" /><span>{page}페이지</span><ActionButton className="ui-button ui-button-secondary" isDisabled={page * 20 >= data!.total || pending} onClick={() => setPage(page + 1)} type="submit" variant="secondary" label="다음 결과" /></nav>}
  </section>;
}
