"use client";

import { useCallback, useEffect, useState } from "react";
import { accountRequest } from "../lib/api";
import { useToast } from "./ToastContext";
import IssueBriefFields, { todayInKorea } from "./IssueBriefFields";

const labels = { EXPERIENCE: "직접 겪은 경험", EVIDENCE: "확인할 근거", ALTERNATIVE: "해결 대안", CONCERN: "우려·다른 의견" };
type Kind = keyof typeof labels;
type Brief = { location: string; observed_on: string; affected: string; desired_change: string; revision: number };
type Contribution = { id: number; kind: Kind; content: string; observed_on: string | null; mine: boolean; can_delete: boolean };
type Workspace = { brief: Brief | null; can_edit: boolean; can_contribute: boolean; counts: Record<Kind, number>; participant_count: number; total: number; items: Contribution[]; mine: Contribution[] };
const emptyBrief: Brief = { location: "", observed_on: "", affected: "", desired_change: "", revision: 0 };

export default function IssueWorkspace({ postId }: { postId: number }) {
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
  const [draft, setDraft] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const path = `/posts/${postId}/workspace`;
  const load = useCallback(async () => {
    setError("");
    try { setData(await accountRequest<Workspace>(`${path}?page=${page}`)); }
    catch (e) { setError((e as Error).message); }
  }, [path, page]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const own = data?.mine.find(item => item.kind === kind);
    setContent(own?.content || ""); setObservedOn(own?.observed_on || "");
  }, [kind, data]);

  async function mutate(action: () => Promise<unknown>, message: string) {
    setPending(true);
    try {
      await action(); setDraft(""); setReviewed(false); setEditing(false);
      showToast(message, "success"); await load();
    } catch (e) { showToast((e as Error).message, "error"); }
    finally { setPending(false); }
  }
  async function generate() {
    setPending(true); setDraft(""); setReviewed(false);
    try { const result = await accountRequest<{ text: string }>(`${path}/proposal`); setDraft(result.text); }
    catch (e) { showToast((e as Error).message, "error"); }
    finally { setPending(false); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob(["\uFEFF", draft], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `모여용_생활의견_${postId}_제안초안.txt`;
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (error) return <section className="seed-panel"><p role="alert">{error}</p><button className="seed-button seed-button-secondary" onClick={load}>다시 불러오기</button></section>;
  if (!data) return <section className="seed-panel" aria-busy="true">문제 해결 공간을 불러오는 중입니다.</section>;
  return <section className="seed-panel account-form issue-workspace" aria-label="함께 만드는 지역 제안">
    <header><h2>함께 만드는 지역 제안</h2></header>
    <section className="account-separator">
      <div className="seed-section-heading"><h3>문제 정보</h3>{data.can_edit && <button className="seed-button seed-button-secondary" disabled={pending} onClick={() => { setBrief(data.brief || emptyBrief); setEditing(!editing); }}>{editing ? "취소" : data.brief ? "문제 정보 수정" : "문제 정보 보완"}</button>}</div>
      {editing ? <form onSubmit={event => { event.preventDefault(); void mutate(() => accountRequest(`${path}/brief`, { method: "PUT", body: JSON.stringify(brief) }), "문제 정리를 저장했습니다."); }}>
        <IssueBriefFields value={brief} onChange={value => setBrief({ ...value, revision: brief.revision })} disabled={pending} />
        <button className="seed-button seed-button-primary" disabled={pending}>문제 정보 저장</button>
      </form> : data.brief ? <dl className="issue-brief">
        <div><dt>장소</dt><dd>{data.brief.location}</dd></div><div><dt>발생·확인 날짜</dt><dd>{data.brief.observed_on}</dd></div>
        {data.brief.affected && <div><dt>영향받는 대상</dt><dd>{data.brief.affected}</dd></div>}{data.brief.desired_change && <div><dt>원하는 변화</dt><dd>{data.brief.desired_change}</dd></div>}
      </dl> : <p>아직 장소와 확인 날짜가 등록되지 않았어요.</p>}
    </section>
    <section className="account-separator">
      <h3>경험과 의견</h3>
      <p>참여 계정 {data.participant_count}개 · 의견 {data.total}건</p>
      <div className="issue-counts">{(Object.keys(labels) as Kind[]).map(key => <span className="seed-chip" key={key}>{labels[key]} {data.counts[key]}</span>)}</div>
      {data.can_contribute ? <form onSubmit={event => { event.preventDefault(); void mutate(() => accountRequest(`${path}/contributions/${kind}`, { method: "PUT", body: JSON.stringify({ content, observed_on: observedOn || null }) }), "의견을 저장했습니다."); }}>
        <label>의견 종류<select value={kind} onChange={e => setKind(e.target.value as Kind)}>{(Object.keys(labels) as Kind[]).map(key => <option value={key} key={key}>{labels[key]}</option>)}</select></label>
        <label>의견 내용<textarea rows={4} required maxLength={2000} value={content} onChange={e => setContent(e.target.value)} placeholder={kind === "EVIDENCE" ? "출처·자료명·관찰 내용을 적어 주세요. 사실 확인에 필요한 단서를 남겨 주세요." : "구체적인 상황과 생각을 적어 주세요. 개인정보는 적지 말아 주세요."} /></label>
        <label>확인 날짜{["EXPERIENCE", "EVIDENCE"].includes(kind) ? " (필수)" : " (선택)"}<input type="date" max={todayInKorea()} required={["EXPERIENCE", "EVIDENCE"].includes(kind)} value={observedOn} onChange={e => setObservedOn(e.target.value)} /></label>
        <p>종류별로 한 건씩 작성할 수 있으며, 다시 저장하면 수정됩니다.</p>
        <button className="seed-button seed-button-primary" disabled={pending}>내 의견 저장</button>
      </form> : <p>이 지역으로 인증된 계정만 의견을 보탤 수 있습니다.</p>}
      <div className="issue-contributions">{data.items.length ? data.items.map(item => <article className="seed-product-card" key={item.id}>
        <div className="issue-counts"><strong>{labels[item.kind]}</strong><span>의견 #{item.id}{item.mine ? " · 내 의견" : ""}{item.observed_on ? ` · 확인일 ${item.observed_on}` : ""}</span></div>
        <p className="issue-content">{item.content}</p>
        {item.can_delete && <button className="account-text-link" disabled={pending} onClick={async () => { if (await confirmAction("이 의견을 삭제하시겠습니까? 이미 내려받은 초안에서는 삭제되지 않습니다.", { danger: true })) void mutate(() => accountRequest(`${path}/contributions/${item.id}`, { method: "DELETE" }), "의견을 삭제했습니다."); }}>의견 삭제</button>}
      </article>) : <p>아직 등록된 의견이 없어요. 첫 경험을 남겨 주세요.</p>}</div>
      {data.total > 20 && <nav aria-label="의견 페이지" className="issue-counts"><button className="seed-button seed-button-secondary" disabled={page === 1 || pending} onClick={() => setPage(page - 1)}>이전</button><span>{page}페이지</span><button className="seed-button seed-button-secondary" disabled={page * 20 >= data.total || pending} onClick={() => setPage(page + 1)}>다음</button></nav>}
    </section>
    <section className="account-separator">
      <h3>제안 초안</h3>
      <p>모인 의견을 자료로 정리합니다. 용인시 공식 민원이 아니며 자동 제출되지 않습니다.</p>
      <button className="seed-button seed-button-primary" disabled={pending || !data.brief} onClick={generate}>제안 초안 만들기</button>
      {draft && <><pre className="issue-draft" tabIndex={0} aria-label="제안 초안 미리보기">{draft}</pre><p>생성 시점의 자료입니다. 이후 수정·삭제 사항은 초안을 다시 만들어 반영하세요.</p><label className="account-checkbox"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />내용과 출처, 개인정보 포함 여부를 검토했습니다.</label><button className="seed-button seed-button-secondary" disabled={!reviewed} onClick={download}>제안 초안 내려받기 (.txt)</button></>}
    </section>
  </section>;
}
