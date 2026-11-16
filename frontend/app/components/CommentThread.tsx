"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { useToast } from "./ToastContext";
import AuthorProfile from "./AuthorProfile";
import MessageButton from "./MessageButton";

type Comment = { id: number; content: string; author_nickname: string; author_profile_image_url?: string | null; created_at: string; parent_id: number | null; reply_to: string | null; deleted: boolean; is_owner: boolean; can_delete: boolean };
type Page = { items: Comment[]; total: number; total_pages: number; current_page: number; page_size: number };

export default function CommentThread({ kind = "posts", id, onChange }: { kind?: "posts" | "news" | "volunteers"; id: number; onChange?: (delta: number) => void }) {
  const [data, setData] = useState<Page | null>(null), [page, setPage] = useState(1);
  const [reply, setReply] = useState<Comment | null>(null), [content, setContent] = useState("");
  const [replyContent, setReplyContent] = useState("");
  const [anonymous, setAnonymous] = useState(false), [signedIn, setSignedIn] = useState(false);
  const [replyAnonymous, setReplyAnonymous] = useState(false);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const scope = useRef(0);
  const { confirmAction, requestText } = useToast();
  const load = useCallback(async (target: number, focusId?: number) => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    setLoading(true); setError(""); setSignedIn(Boolean(localStorage.getItem("token")));
    try {
      const next = await accountRequest<Page>(`/${kind}/${id}/comment-page?page=${target}${focusId ? `&focus_id=${focusId}` : ""}`, { signal: controller.signal });
      if (!Array.isArray(next.items) || !Number.isInteger(next.total_pages) || next.total_pages < 1) throw new Error("댓글 응답을 확인하지 못했습니다.");
      if (!controller.signal.aborted) { setData(next); setPage(next.current_page); }
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [id, kind]);
  useEffect(() => {
    const currentScope = scope;
    const reset = () => { currentScope.current++; setReply(null); setContent(""); setReplyContent(""); setData(null); setPage(1); setBusy(false); void load(1); };
    reset();
    window.addEventListener("auth-changed", reset);
    return () => { currentScope.current++; active.current?.abort(); window.removeEventListener("auth-changed", reset); };
  }, [load]);
  async function submit(e: React.FormEvent, target: Comment | null) {
    const draft = target ? replyContent : content;
    e.preventDefault(); if (busy || loading || !draft.trim()) return;
    const generation = scope.current; setBusy(true); setError("");
    try {
      const created = await accountRequest<Comment>(`/${kind}/${id}/comments`, { method: "POST", body: JSON.stringify({ content: draft.trim(), parent_id: target?.id ?? null, is_anonymous: kind === "posts" && (target ? replyAnonymous : anonymous) }) });
      if (generation !== scope.current) return;
      if (target) { setReplyContent(""); setReply(null); } else setContent("");
      onChange?.(1);
      if (!target && data && page === data.total_pages && data.items.length < data.page_size) {
        setData({ ...data, items: [...data.items, created], total: data.total + 1 });
      } else await load(page, created.id);
    } catch (e) { if (generation === scope.current) setError((e as Error).message); }
    finally { if (generation === scope.current) setBusy(false); }
  }
  async function remove(comment: Comment) {
    let reason = "";
    if (!comment.is_owner) {
      const answer = await requestText("댓글 삭제 사유를 입력해 주세요.", "부적절한 내용", { title: "댓글 삭제", confirmLabel: "삭제", danger: true, required: true });
      if (answer === null) return; reason = answer;
    } else if (!await confirmAction("댓글을 삭제하시겠습니까? 답글이 있으면 삭제된 댓글 자리만 남습니다.", { title: "댓글 삭제", confirmLabel: "삭제", danger: true })) return;
    setBusy(true); setError(""); const generation = scope.current;
    try {
      const path = kind === "posts" ? `/posts/comments/${comment.id}?reason=${encodeURIComponent(reason)}` : `/${kind}/${id}/comments/${comment.id}`;
      await accountRequest(path, { method: "DELETE" });
      if (generation !== scope.current) return;
      if (reply?.id === comment.id) { setReply(null); setReplyContent(""); }
      onChange?.(-1); await load(page);
    } catch (e) { if (generation === scope.current) setError((e as Error).message); }
    finally { if (generation === scope.current) setBusy(false); }
  }
  function composer(target: Comment | null) {
    const fieldId = `comment-${kind}-${id}${target ? `-reply-${target.id}` : ""}`;
    const draft = target ? replyContent : content;
    return <form className="comment-composer" onSubmit={e => submit(e, target)}>
      {target && <div className="issue-actions"><span className="comment-mention">@{target.author_nickname}</span><button type="button" disabled={busy} className="account-text-link" onClick={() => setReply(null)}>답글 취소</button></div>}
      <label className="sr-only" htmlFor={fieldId}>{target ? "답글 내용" : "댓글 내용"}</label>
      <textarea id={fieldId} autoFocus={Boolean(target)} rows={2} maxLength={1000} required value={draft} disabled={busy} onChange={e => target ? setReplyContent(e.target.value) : setContent(e.target.value)} placeholder={target ? "이 댓글에 답글을 남겨주세요." : "따뜻한 댓글을 남겨주세요."} />
      <div className="issue-actions">{kind === "posts" && <label className="account-checkbox"><input type="checkbox" checked={target ? replyAnonymous : anonymous} disabled={busy} onChange={e => target ? setReplyAnonymous(e.target.checked) : setAnonymous(e.target.checked)} />익명</label>}
        <button className="ui-button ui-button-primary" disabled={busy || loading || !draft.trim()}>{busy ? "등록 중…" : target ? "답글 등록" : "댓글 등록"}</button></div>
    </form>;
  }
  return <section className="ui-panel comment-thread" aria-label="댓글" aria-busy={loading}>
    <h2>댓글 {data?.total ?? ""}</h2>
    {error && <p role="alert">{error} <button className="account-text-link" onClick={() => load(page)}>다시 불러오기</button></p>}
    {loading && !data && <p role="status">댓글을 불러오는 중입니다.</p>}
    {!signedIn && <p><Link className="account-text-link" href="/login">로그인하고 댓글 남기기</Link></p>}
    {signedIn && composer(null)}
    {data?.items.map(comment => <article key={comment.id} className={`comment-item ${comment.parent_id ? "comment-reply" : ""}`}>
      <div className="comment-meta author-line"><AuthorProfile nickname={comment.author_nickname} photo={comment.author_profile_image_url} label="댓글 작성자" details={<time>{new Date(/Z$|[+-]\d{2}:\d{2}$/.test(comment.created_at) ? comment.created_at : comment.created_at + "Z").toLocaleString("ko-KR", {year:"numeric", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit"})}</time>} />
        <div className="author-line-actions">
        {signedIn && !comment.is_owner && !comment.deleted && <MessageButton target={{type:kind === "posts" ? "post_comment" : kind === "news" ? "news_comment" : "volunteer_comment", id:comment.id, name:comment.author_nickname}} />}
        {comment.can_delete && !comment.deleted && <button className="account-text-link" disabled={busy} onClick={() => remove(comment)}>삭제</button>}</div></div>
      {comment.reply_to && <span className="comment-mention">@{comment.reply_to}</span>}
      {signedIn && !comment.parent_id && !comment.deleted ? <button type="button" className="comment-body" disabled={busy} aria-label={`${comment.author_nickname} 댓글에 답글 달기`} onClick={() => { if(reply?.id !== comment.id) { setReplyContent(""); setReplyAnonymous(false); } setReply(comment); }}>{comment.content}<span className="comment-reply-label">답글 달기</span></button> : <p className="comment-body">{comment.content}</p>}
      {reply?.id === comment.id && composer(comment)}
    </article>)}
    {!loading && data?.total === 0 && <p className="ui-description">등록된 댓글이 없습니다.</p>}
    {data && data.total_pages > 1 && <nav className="comment-pagination" aria-label="댓글 페이지">
      <button disabled={busy || loading || page === 1} onClick={() => { setReply(null); void load(page-1); }}>이전</button>
      {Array.from({ length: Math.min(5, data.total_pages) }, (_, i) => Math.max(1, Math.min(page-2, data.total_pages-4))+i).map(n => <button key={n} disabled={busy || loading} aria-current={n === page ? "page" : undefined} aria-label={`댓글 ${n}페이지`} onClick={() => { setReply(null); void load(n); }}>{n}</button>)}
      <button disabled={busy || loading || page === data.total_pages} onClick={() => { setReply(null); void load(page+1); }}>다음</button>
    </nav>}
  </section>;
}
