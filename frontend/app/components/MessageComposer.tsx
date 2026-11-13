"use client";
import ActionButton from "@/app/components/ActionButton";

import { useEffect, useRef, useState } from "react";
import { accountRequest } from "../lib/api";
import Modal from "./Modal";

export type MessageTarget = { type: "post" | "post_comment" | "news_comment" | "volunteer" | "volunteer_comment" | "message"; id: number; name: string };

export default function MessageComposer({ target, defaultAnonymous = false, onClose, onSent }: {
  target: MessageTarget; defaultAnonymous?: boolean; onClose: () => void; onSent: () => void;
}) {
  const [content, setContent] = useState("");
  const [anonymous, setAnonymous] = useState(defaultAnonymous);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const pending = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  useEffect(() => {
    const reset = () => { setContent(""); onClose(); };
    window.addEventListener("auth-changed", reset);
    return () => window.removeEventListener("auth-changed", reset);
  }, [onClose]);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || !content.trim()) return;
    pending.current = true; setBusy(true); setError("");
    const token = localStorage.getItem("token");
    try {
      const payload = { target_type: target.type, target_id: target.id, content: content.trim(), is_anonymous: anonymous };
      const signature = JSON.stringify(payload);
      if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
      await accountRequest("/messages", { method: "POST", body: JSON.stringify({ ...payload, request_key: attempt.current.key }) });
      if (localStorage.getItem("token") === token) onSent();
    } catch (e) { if (localStorage.getItem("token") === token) setError((e as Error).message); }
    finally { pending.current = false; setBusy(false); }
  }
  return <Modal title="쪽지" onClose={onClose} busy={busy} dismissOnBackdrop={false}>
    <form className="message-composer" onSubmit={send}>
      <p><strong>{target.name}</strong>에게</p>
      <label className="sr-only" htmlFor="private-message-content">쪽지 내용</label>
      <textarea id="private-message-content" data-dialog-focus rows={6} maxLength={2000} required disabled={busy} value={content} onChange={e => setContent(e.target.value)} placeholder="전하고 싶은 내용을 입력해 주세요." />
      <label className="account-checkbox"><input type="checkbox" checked={anonymous} disabled={busy} onChange={e => setAnonymous(e.target.checked)} />익명으로 보내기</label>
      <p className="ui-description">{anonymous ? "상대에게 ‘익명 주민’으로 표시됩니다." : "상대에게 내 닉네임으로 표시됩니다."}</p>
      {error && <p role="alert">{error}</p>}
      <div className="issue-actions"><ActionButton type="button" className="ui-button ui-button-secondary" isDisabled={busy} onClick={onClose} variant="secondary" label="취소" /><ActionButton className="ui-button ui-button-primary" isDisabled={busy || !content.trim()} type="submit" variant="primary" label={busy ? "보내는 중…" : "보내기"} /></div>
    </form>
  </Modal>;
}
