"use client";
import ActionButton from "@/app/components/ActionButton";

import { can, StaffInfo } from "../../lib/permissions";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { useToast } from "../../components/ToastContext";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ServiceTitle from "../../components/ServiceTitle";
import BackButton from "../../components/BackButton";
import { accountRequest, readApiError } from "../../lib/api";
import { inquiryCategories, ticketStatus, type Ticket } from "../../lib/support";
type Notice = { id: number; title: string; content: string; pinned: boolean };

export default function AdminSupportPage() {
  const { confirmAction } = useToast();
  const router = useRouter();
  const [ready, setReady] = useState(false), [tab, setTab] = useState("TICKETS"), [busy, setBusy] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]), [notices, setNotices] = useState<Notice[]>([]), [selected, setSelected] = useState<Ticket | null>(null);
  const [reply, setReply] = useState(""), [title, setTitle] = useState(""), [content, setContent] = useState(""), [pinned, setPinned] = useState(false), [editing, setEditing] = useState<number | null>(null);
  const [staff, setStaff] = useState<StaffInfo | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true), [listError, setListError] = useState("");
  const load = useCallback(async (user: StaffInfo | null) => {
    setLoading(true); setListError("");
    try {
      const [tickets, notices] = await Promise.all([can(user, "support.manage") ? accountRequest<Ticket[]>("/support/admin/tickets") : Promise.resolve([]), accountRequest<Notice[]>("/support/notices")]);
      setTickets(tickets); setNotices(notices);
    } catch (error) { setListError((error as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { accountRequest<StaffInfo>("/users/me").then(async user => {
    if (!can(user, "support.manage") && !can(user, "notices.manage")) { router.replace("/"); return; } setStaff(user); setTab(can(user, "support.manage") ? "TICKETS" : "NOTICES"); setReady(true); await load(user);
  }).catch(error => setError(error.message)); }, [router, load]);
  const perform = async (action: () => Promise<void>) => {
    setError(""); setBusy(true); try { await action(); } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  };
  return <main className="ui-page support-page"><BackButton onBack={() => selected ? setSelected(null) : router.push("/admin")} /><header className="board-heading my-6"><ServiceTitle icon="note" mascot={false}>고객지원 관리</ServiceTitle></header>
    {error && <p role="alert" className="ui-callout ui-callout-danger mb-6">{error}</p>}
    {listError && <div role="alert" className="ui-callout ui-callout-danger mb-6">목록을 불러오지 못했습니다. {listError}<ActionButton type="button" className="ui-button ui-button-secondary ml-3" isDisabled={busy || loading} onClick={() => void load(staff)} variant="secondary" label="다시 불러오기" /></div>}
    {!ready ? <p role="status">관리자 권한을 확인하고 있습니다...</p> : <>
      {staff?.is_admin && <ActionButton type="button" className="ui-button ui-button-secondary mb-6" isDisabled={busy} onClick={() => void perform(async () => {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/admin/withdrawals/export`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(await readApiError(response, "탈퇴 기록을 내려받지 못했습니다."));
        const url = URL.createObjectURL(await response.blob()), link = document.createElement("a");
        link.href = url; link.download = "회원_탈퇴_기록.xlsx"; document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })} variant="secondary" label="탈퇴 사유 Excel 다운로드" />}
      <div className="ui-tabs mb-6" role="group" aria-label="고객지원 관리 분류">{can(staff, "support.manage") && <button type="button" aria-pressed={tab === "TICKETS"} onClick={() => { setTab("TICKETS"); setSelected(null); }}>고객센터 문의{!loading && !listError && ` (${tickets.filter(row => row.status !== "ANSWERED").length})`}</button>}{can(staff, "notices.manage") && <button type="button" aria-pressed={tab === "NOTICES"} onClick={() => { setTab("NOTICES"); setSelected(null); }}>플랫폼 공지사항</button>}</div>
      {tab === "TICKETS" ? selected ? <section className="ui-panel account-form support-article"><span className="ui-chip">{ticketStatus(selected.status)}</span><h2>{selected.title}</h2><p className="ui-description">{selected.nickname} · {inquiryCategories.find(([value]) => value === selected.category)?.[1]}</p><p>{selected.content}</p>
        {selected.replies?.map(row => <article key={row.id} className="support-reply"><strong>관리자 답변</strong><time>{new Date(row.created_at).toLocaleString("ko-KR")}</time><p>{row.content}</p></article>)}
        <form onSubmit={event => { event.preventDefault(); void perform(async () => {
          await accountRequest(`/support/admin/tickets/${selected.id}/replies`, { method: "POST", body: JSON.stringify({ content: reply }) });
          setReply(""); setSelected(await accountRequest<Ticket>(`/support/tickets/${selected.id}`)); await load(staff);
        }); }}><label>답변 작성<textarea required maxLength={10000} rows={6} value={reply} onChange={event => setReply(event.target.value)} /></label><ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label="답변 등록" /></form>
      </section> : <section className="ui-panel account-form">{loading ? <p role="status">문의 내역을 불러오는 중입니다...</p> : !listError && !tickets.length && <p className="ui-description">접수된 문의가 없습니다.</p>}{tickets.map(row => <button type="button" disabled={busy} key={row.id} className="support-menu-row" onClick={() => void perform(async () => { setReply(""); setSelected(await accountRequest<Ticket>(`/support/tickets/${row.id}`)); await load(staff); })}><div><span className="ui-chip mb-2">{ticketStatus(row.status)}</span><strong>{row.title}</strong><p>{row.nickname} · {inquiryCategories.find(([value]) => value === row.category)?.[1]}</p></div><span aria-hidden="true">›</span></button>)}</section> : <div className="space-y-6">
        <form className="ui-panel account-form" onSubmit={event => { event.preventDefault(); void perform(async () => {
          await accountRequest(editing ? `/support/admin/notices/${editing}` : "/support/admin/notices", { method: editing ? "PUT" : "POST", body: JSON.stringify({ title, content, pinned }) });
          setTitle(""); setContent(""); setPinned(false); setEditing(null); await load(staff);
        }); }}><h2>{editing ? "공지사항 수정" : "공지사항 등록"}</h2><label>제목<input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} /></label><label>내용<textarea required rows={8} maxLength={10000} value={content} onChange={event => setContent(event.target.value)} /></label>
          <label className="account-checkbox"><input type="checkbox" checked={pinned} onChange={event => setPinned(event.target.checked)} />중요 공지로 상단 고정</label><div className="flex gap-2"><ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label={editing ? "수정 저장" : "공지 등록"} />{editing && <ActionButton type="button" className="ui-button ui-button-secondary" onClick={() => { setEditing(null); setTitle(""); setContent(""); setPinned(false); }} variant="secondary" label="취소" />}</div>
        </form>
        <section className="ui-panel account-form"><h2>등록된 플랫폼 공지</h2>{notices.map(row => <article key={row.id} className="account-user-row"><strong>{row.title}</strong><div className="flex gap-2"><ActionButton type="button" isDisabled={busy} className="ui-button ui-button-secondary" onClick={() => { setEditing(row.id); setTitle(row.title); setContent(row.content); setPinned(row.pinned); window.scrollTo({ top: 0, behavior: "smooth" }); }} variant="secondary" label="수정" /><ActionButton type="button" isDisabled={busy} className="ui-button ui-button-secondary" onClick={async () => { if ((await confirmAction("이 플랫폼 공지사항을 삭제하시겠습니까?", { title: "공지사항 삭제", confirmLabel: "삭제", danger: true }))) void perform(async () => { await accountRequest(`/support/admin/notices/${row.id}`, { method: "DELETE" }); await load(staff); }); }} variant="secondary" label="삭제" /></div></article>)}</section>
      </div>}
    </>}
  </main>;
}
