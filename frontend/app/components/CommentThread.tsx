"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { useToast } from "./ToastContext";

type Comment = { id: number; content: string; author_nickname: string; created_at: string; parent_id: number | null; reply_to: string | null; deleted: boolean; is_owner: boolean; can_delete: boolean };
type Page = { items: Comment[]; total: number; total_pages: number; current_page: number; page_size: number };

export default function CommentThread({ kind = "posts", id, onChange }: { kind?: "posts" | "news" | "volunteers"; id: number; onChange?: () => void }) {
  const [data, setData] = useState<Page | null>(null), [page, setPage] = useState(1);
  const [reply, setReply] = useState<Comment | null>(null), [content, setContent] = useState("");
  const [anonymous, setAnonymous] = useState(false), [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null), heading = useRef<HTMLHeadingElement>(null);
  const { confirmAction, requestText } = useToast();
  const load = useCallback(async (target: number) => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    setLoading(true); setError(""); setData(null); setSignedIn(Boolean(localStorage.getItem("token")));
    try {
      const next = await accountRequest<Page>(`/${kind}/${id}/comment-page?page=${target}`, { signal: controller.signal });
      if (!Array.isArray(next.items) || !Number.isInteger(next.total_pages) || next.total_pages < 1) throw new Error("댓글 응답을 확인하지 못했어요.");
      if (!controller.signal.aborted) { setData(next); setPage(next.current_page); }
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [id, kind]);
  useEffect(() => {
    setReply(null); setContent(""); void load(1);
    const reset = () => { setReply(null); setContent(""); void load(1); };
    window.addEventListener("auth-changed", reset);
    return () => { active.current?.abort(); window.removeEventListener("auth-changed", reset); };
  }, [load]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy || loading || !content.trim()) return;
    const generation = active.current; setBusy(true); setError("");
    try {
      await accountRequest(`/${kind}/${id}/comments`, { method: "POST", body: JSON.stringify({ content: content.trim(), parent_id: reply?.id ?? null, is_anonymous: kind === "posts" && anonymous }) });
      if (generation !== active.current) return;
      setContent(""); setReply(null);
      await load(Math.ceil(((data?.total ?? 0) + 1) / 6)); onChange?.();
    } catch (e) { if (generation === active.current) setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(comment: Comment) {
    let reason = "";
    if (!comment.is_owner) {
      const answer = await requestText("댓글 삭제 사유를 입력해 주세요.", "부적절한 내용", { title: "댓글 삭제", confirmLabel: "삭제", danger: true, required: true });
      if (answer === null) return; reason = answer;
    } else if (!await confirmAction("댓글을 삭제하시겠습니까? 답글이 있으면 삭제된 댓글 자리만 남습니다.", { title: "댓글 삭제", confirmLabel: "삭제", danger: true })) return;
    setBusy(true); setError(""); const generation = active.current;
    try {
      const path = kind === "posts" ? `/posts/comments/${comment.id}?reason=${encodeURIComponent(reason)}` : `/${kind}/${id}/comments/${comment.id}`;
      await accountRequest(path, { method: "DELETE" });
      if (generation !== active.current) return;
      if (reply?.id === comment.id) { setReply(null); setContent(""); }
      await load(page); onChange?.();
    } catch (e) { if (generation === active.current) setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function composer(target: Comment | null) {
    return <form className="comment-composer" onSubmit={submit}>
      {target && <div className="issue-actions"><span className="comment-mention">@{target.author_nickname}</span><button type="button" disabled={busy} className="account-text-link" onClick={() => setReply(null)}>답글 취소</button></div>}
      <label className="sr-only" htmlFor={`comment-${kind}-${id}`}>{target ? "답글 내용" : "댓글 내용"}</label>
      <textarea id={`comment-${kind}-${id}`} autoFocus={Boolean(target)} rows={2} maxLength={1000} required value={content} disabled={busy} onChange={e => setContent(e.target.value)} placeholder={target ? "이 댓글에 답글을 남겨주세요." : "따뜻한 댓글을 남겨주세요."} />
      <div className="issue-actions">{kind === "posts" && <label className="account-checkbox"><input type="checkbox" checked={anonymous} disabled={busy} onChange={e => setAnonymous(e.target.checked)} />익명</label>}
        <button className="seed-button seed-button-primary" disabled={busy || loading || !content.trim()}>{busy ? "등록 중…" : target ? "답글 등록" : "댓글 등록"}</button></div>
    </form>;
  }
  return <section className="seed-panel comment-thread" aria-label="댓글">
    <h2 ref={heading} tabIndex={-1}>댓글 {data?.total ?? ""}</h2>
    <p className="seed-description">한 페이지에 6개씩 표시해요. 댓글을 누르면 바로 아래에서 한 단계 답글을 쓸 수 있어요.</p>
    {error && <p role="alert">{error} <button className="account-text-link" onClick={() => load(page)}>다시 불러오기</button></p>}
    {loading && <p role="status">댓글을 불러오고 있어요.</p>}
    {!signedIn && <p><Link className="account-text-link" href="/login">로그인하고 댓글 남기기</Link></p>}
    {signedIn && !reply && composer(null)}
    {data?.items.map(comment => <article key={comment.id} className={`comment-item ${comment.parent_id ? "comment-reply" : ""}`}>
      <div className="comment-meta"><strong>{comment.author_nickname}</strong><time>{new Date(/Z$|[+-]\d{2}:\d{2}$/.test(comment.created_at) ? comment.created_at : comment.created_at + "Z").toLocaleString("ko-KR")}</time>
        {comment.can_delete && !comment.deleted && <button className="account-text-link" disabled={busy} onClick={() => remove(comment)}>삭제</button>}</div>
      {comment.reply_to && <span className="comment-mention">@{comment.reply_to}</span>}
      {signedIn && !comment.parent_id && !comment.deleted ? <button type="button" className="comment-body" disabled={busy} aria-label={`${comment.author_nickname} 댓글에 답글 달기`} onClick={() => setReply(comment)}>{comment.content}<span className="comment-reply-label">답글 달기</span></button> : <p className="comment-body">{comment.content}</p>}
      {reply?.id === comment.id && composer(comment)}
    </article>)}
    {!loading && data?.total === 0 && <p className="seed-description">아직 댓글이 없어요. 첫 의견을 남겨주세요.</p>}
    {data && data.total_pages > 1 && <nav className="comment-pagination" aria-label="댓글 페이지">
      <button disabled={busy || page === 1} onClick={() => { setReply(null); void load(page-1); heading.current?.focus(); }}>이전</button>
      {Array.from({ length: Math.min(5, data.total_pages) }, (_, i) => Math.max(1, Math.min(page-2, data.total_pages-4))+i).map(n => <button key={n} disabled={busy} aria-current={n === page ? "page" : undefined} aria-label={`댓글 ${n}페이지`} onClick={() => { setReply(null); void load(n); heading.current?.focus(); }}>{n}</button>)}
      <button disabled={busy || page === data.total_pages} onClick={() => { setReply(null); void load(page+1); heading.current?.focus(); }}>다음</button>
    </nav>}
  </section>;
}
