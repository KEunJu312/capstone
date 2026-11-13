"use client";
import ActionButton from "@/app/components/ActionButton";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SupportFrame from "../../components/SupportFrame";
import { accountRequest } from "../../lib/api";
import { inquiryCategories, ticketStatus, type Ticket } from "../../lib/support";

export default function ContactPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Ticket[]>([]), [selected, setSelected] = useState<Ticket | null>(null);
  const [tab, setTab] = useState<"FORM" | "HISTORY">("FORM");
  const [category, setCategory] = useState(""), [title, setTitle] = useState(""), [content, setContent] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [loading, setLoading] = useState(true), [listError, setListError] = useState("");
  const load = useCallback(() => accountRequest<Ticket[]>("/support/tickets")
    .then(rows => { setRows(rows); setListError(""); })
    .catch(error => setListError(error.message))
    .finally(() => setLoading(false)), []);
  const open = useCallback(async (id: number) => {
    return accountRequest<Ticket>(`/support/tickets/${id}`).then(async ticket => { setSelected(ticket); setTab("HISTORY"); setError(""); await load(); })
      .catch((error: Error) => setError(error.message)).finally(() => setBusy(false));
  }, [load]);
  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    void load();
    const id = new URLSearchParams(window.location.search).get("ticket");
    if (id && /^\d+$/.test(id)) void open(Number(id));
  }, [router, load, open]);
  return <SupportFrame title="고객센터" onBack={() => selected ? setSelected(null) : router.push("/support")}>
    <div className="ui-tabs mb-6" role="group" aria-label="고객센터 메뉴"><button type="button" aria-pressed={tab === "FORM"} onClick={() => { setTab("FORM"); setSelected(null); }}>문의하기</button><button type="button" aria-pressed={tab === "HISTORY"} onClick={() => { setTab("HISTORY"); setSelected(null); }}>문의 내역 {rows.some(row => row.unread) && <span className="ui-chip">새 답변</span>}</button></div>
    {error && <p role="alert" className="ui-callout ui-callout-danger mb-6">{error}</p>}
    {listError && <div role="alert" className="ui-callout ui-callout-danger mb-6">문의 목록을 불러오지 못했습니다. {listError}<ActionButton type="button" className="ui-button ui-button-secondary ml-3" isDisabled={busy || loading} onClick={() => { setLoading(true); void load(); }} variant="secondary" label="다시 불러오기" /></div>}
    {tab === "FORM" ? <form className="ui-panel account-form" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError("");
      try { const row = await accountRequest<Ticket>("/support/tickets", { method: "POST", body: JSON.stringify({ category, title, content }) }); setSelected(row); setTab("HISTORY"); setTitle(""); setContent(""); setCategory(""); await load(); }
      catch (error) { setError((error as Error).message); } finally { setBusy(false); }
    }}>
      <h2>어떤 점이 불편하셨나요?</h2>
      <label>문의 분류<select required value={category} onChange={event => setCategory(event.target.value)}><option value="">분류를 선택해 주세요.</option>{inquiryCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>제목<input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} placeholder="불편한 내용을 한 줄로 적어 주세요." /></label>
      <label>자세한 내용<textarea required minLength={1} maxLength={10000} rows={8} value={content} onChange={event => setContent(event.target.value)} placeholder="문제가 생긴 화면, 발생 시점, 진행한 동작과 원하는 개선 사항을 적어 주세요." /></label>
      <p className="ui-description">비밀번호·인증번호·주민등록번호·카드번호는 적지 마세요. 문의와 답변은 본인과 관리자만 확인할 수 있습니다.</p>
      <ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label={busy ? "접수 중..." : "문의 접수하기"} />
    </form> : selected ? <section className="ui-panel account-form support-article"><span className="ui-chip">{ticketStatus(selected.status)}</span><h2>{selected.title}</h2><time>{new Date(selected.created_at).toLocaleString("ko-KR")}</time><p>{selected.content}</p>
      {selected.replies?.map(reply => <article className="support-reply" key={reply.id}><strong>관리자 답변</strong><time>{new Date(reply.created_at).toLocaleString("ko-KR")}</time><p>{reply.content}</p></article>)}
      {!selected.replies?.length && <p className="ui-description">문의가 접수되었습니다. 관리자가 확인한 뒤 이곳에서 답변을 확인할 수 있습니다.</p>}
    </section> : <section className="ui-panel account-form">{loading ? <p role="status">문의 내역을 불러오는 중입니다...</p> : !listError && !rows.length && <p className="ui-description">아직 등록한 문의가 없습니다.</p>}{rows.map(row => <button type="button" key={row.id} disabled={busy} className="support-menu-row" onClick={() => { setBusy(true); setError(""); void open(row.id); }}><div><span className="ui-chip mb-2">{row.unread ? "새 답변" : ticketStatus(row.status)}</span><strong>{row.title}</strong><p>{new Date(row.updated_at).toLocaleDateString("ko-KR")}</p></div><span aria-hidden="true">›</span></button>)}</section>}
  </SupportFrame>;
}
