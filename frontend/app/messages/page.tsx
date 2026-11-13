"use client";
import ActionButton from "@/app/components/ActionButton";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { accountRequest } from "../lib/api";
import MessageComposer from "../components/MessageComposer";
import MessageIcon from "../components/MessageIcon";
import Modal from "../components/Modal";
import { useToast } from "../components/ToastContext";

type Message = { id: number; sender_name: string; recipient_name: string; content: string; is_anonymous: boolean; is_read: boolean; incoming: boolean; reply_anonymous: boolean; created_at: string };
type Mailbox = { items: Message[]; total: number; current_page: number; total_pages: number };
const dateLabel = (value: string) => new Date(/Z$|[+-]\d{2}:\d{2}$/.test(value) ? value : value + "Z").toLocaleString("ko-KR", {year:"numeric", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit"});

function MailboxPage() {
  const router = useRouter(), search = useSearchParams();
  const { showToast } = useToast();
  const box = search.get("box") === "sent" ? "sent" : "received";
  const requestedPage = Number(search.get("page") || 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100000 ? requestedPage : 1;
  const selected = search.get("message");
  const [data, setData] = useState<Mailbox | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [message, setMessage] = useState<Message | null>(null), [replying, setReplying] = useState(false), [opening, setOpening] = useState(false);
  const [revision, setRevision] = useState(0);
  const [detailRevision, setDetailRevision] = useState(0);
  const [readError, setReadError] = useState("");
  const active = useRef<AbortController | null>(null);
  const [previousMailbox, setPreviousMailbox] = useState({ box, page, revision });
  const [previousDetail, setPreviousDetail] = useState({ selected, detailRevision });
  const validSelected = !!selected && /^[1-9]\d*$/.test(selected) && Number.isSafeInteger(Number(selected));
  if (previousMailbox.box !== box || previousMailbox.page !== page || previousMailbox.revision !== revision) {
    setPreviousMailbox({ box, page, revision }); setData(null); setError(""); setLoading(true);
  }
  if (previousDetail.selected !== selected || previousDetail.detailRevision !== detailRevision) {
    setPreviousDetail({ selected, detailRevision }); setMessage(null); setReplying(false); setOpening(validSelected); setReadError("");
  }
  const refresh = useCallback(() => setRevision(value => value + 1), [setRevision]);
  useEffect(() => {
    const reset = () => { active.current?.abort(); setData(null); setMessage(null); setReplying(false); refresh(); setDetailRevision(value => value + 1); };
    window.addEventListener("auth-changed", reset);
    return () => { window.removeEventListener("auth-changed", reset); active.current?.abort(); };
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    const token = localStorage.getItem("token");
    if (!token) { router.replace("/login"); return; }
    void accountRequest<Mailbox>(`/messages?box=${box}&page=${page}`, { signal: controller.signal }).then(next => {
      if (!controller.signal.aborted && localStorage.getItem("token") === token) setData(next);
    }).catch(e => { if (!controller.signal.aborted && localStorage.getItem("token") === token) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [box, page, revision, router]);
  useEffect(() => {
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    const token = localStorage.getItem("token");
    if (!selected || !token) return;
    if (!validSelected) return;
    void (async () => {
      try {
        let row = await accountRequest<Message>(`/messages/${selected}`, { signal: controller.signal });
        if (controller.signal.aborted || localStorage.getItem("token") !== token) return;
        setMessage(row); setError("");
        setOpening(false);
        if (row.incoming && !row.is_read) {
          try {
            row = await accountRequest<Message>(`/messages/${selected}/read`, { method: "PATCH", signal: controller.signal });
          } catch {
            if (!controller.signal.aborted && localStorage.getItem("token") === token) setReadError("쪽지는 열었지만 읽음 상태를 저장하지 못했습니다.");
            return;
          }
        }
        if (controller.signal.aborted || localStorage.getItem("token") !== token) return;
        setMessage(row);
        setData(current => current && ({ ...current, items: current.items.map(item => item.id === row.id ? row : item) }));
        window.dispatchEvent(new Event("notifications-changed"));
      } catch (e) { if (!controller.signal.aborted && localStorage.getItem("token") === token) setError((e as Error).message); }
      finally { if (!controller.signal.aborted) setOpening(false); }
    })();
    return () => controller.abort();
  }, [selected, detailRevision, validSelected]);
  const mailboxUrl = (nextBox = box, nextPage = page) => `/messages?box=${nextBox}&page=${nextPage}`;
  const close = () => { active.current?.abort(); setMessage(null); setReplying(false); setOpening(false); setReadError(""); router.replace(mailboxUrl()); };
  return <main className="ui-page messages-page">
    <header className="board-heading"><h1 className="service-title"><MessageIcon /><span>쪽지함</span></h1></header>
    <nav className="message-tabs" aria-label="쪽지함 구분">
      <ActionButton className="ui-button ui-button-secondary" aria-pressed={box === "received"} onClick={() => router.push(mailboxUrl("received", 1))} type="submit" variant="secondary" label="받은 쪽지" />
      <ActionButton className="ui-button ui-button-secondary" aria-pressed={box === "sent"} onClick={() => router.push(mailboxUrl("sent", 1))} type="submit" variant="secondary" label="보낸 쪽지" />
    </nav>
    {selected && !validSelected && <p role="alert">쪽지를 찾을 수 없습니다.</p>}
    {error && <p role="alert">{error} <button className="account-text-link" onClick={() => { refresh(); setDetailRevision(value => value + 1); }}>다시 불러오기</button></p>}
    {opening && <p role="status">쪽지를 여는 중입니다.</p>}
    <section className="notification-list" aria-label={box === "received" ? "받은 쪽지 목록" : "보낸 쪽지 목록"}>
      {loading ? <p className="notification-empty" role="status">쪽지를 불러오고 있습니다.</p> : !error && data?.items.length === 0 ? <p className="notification-empty">{box === "received" ? "받은 쪽지가 없습니다." : "보낸 쪽지가 없습니다."}</p> : data?.items.map(row => <button type="button" key={row.id} className={`notification-row${row.incoming && !row.is_read ? " notification-unread" : ""}`} onClick={() => router.push(`${mailboxUrl()}&message=${row.id}`)}>
        <span className="notification-copy"><strong>{box === "received" ? row.sender_name : `${row.recipient_name}에게`}{row.incoming && !row.is_read && <span className="ui-chip ml-2">안 읽음</span>}{!row.incoming && row.is_anonymous && <span className="ui-chip ml-2">익명 발송</span>}</strong><span className="message-preview">{row.content}</span><time>{dateLabel(row.created_at)}</time></span>
      </button>)}
    </section>
    {data && data.total_pages > 1 && <nav className="comment-pagination" aria-label="쪽지 페이지"><button disabled={loading || data.current_page <= 1} onClick={() => router.push(mailboxUrl(box, data.current_page - 1))}>이전</button><span>{data.current_page} / {data.total_pages}</span><button disabled={loading || data.current_page >= data.total_pages} onClick={() => router.push(mailboxUrl(box, data.current_page + 1))}>다음</button></nav>}
    {message && !replying && <Modal title={message.incoming ? "받은 쪽지" : "보낸 쪽지"} onClose={close}>
      {readError && <p role="alert">{readError} <button type="button" className="account-text-link" onClick={() => setDetailRevision(value => value + 1)}>읽음 상태 다시 저장</button></p>}
      <div className="message-detail"><div className="message-detail-meta"><p><strong>{message.incoming ? message.sender_name : message.recipient_name}</strong>{message.incoming ? "에게서" : "에게"}{message.is_anonymous && !message.incoming && " · 익명 발송"}</p><time dateTime={message.created_at}>{dateLabel(message.created_at)}</time></div><p className="message-content">{message.content}</p>{message.incoming && <ActionButton className="ui-button ui-button-primary" onClick={() => setReplying(true)} type="submit" variant="primary" label="답장" />}</div>
    </Modal>}
    {message && replying && <MessageComposer target={{type:"message", id:message.id, name:message.sender_name}} defaultAnonymous={message.reply_anonymous} onClose={() => setReplying(false)} onSent={() => { close(); showToast("답장을 보냈습니다.", "success"); refresh(); }} />}
  </main>;
}

export default function MessagesPage() {
  return <Suspense fallback={<main className="ui-page" role="status">쪽지함을 불러오고 있습니다.</main>}><MailboxPage /></Suspense>;
}
