"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Modal from "./Modal";
import ActionButton from "./ActionButton";
import { accountRequest } from "../lib/api";
import { serviceHelp } from "../lib/service-help";

type Reply = { answer: string; links: { title: string; href: string }[] };

export default function ServiceHelp() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<(typeof serviceHelp)[number] | null>(null);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<(Reply & { question: string })[]>([]);
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const latest = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { latest.current?.scrollIntoView?.({ block: "nearest" }); }, [messages]);
  function close() {
    request.current?.abort(); request.current = null;
    setOpen(false); setSelected(null); setQuestion(""); setMessages([]); setError(""); setPending(false);
  }
  async function ask(event: React.FormEvent) {
    event.preventDefault();
    if (!question.trim() || request.current) return;
    const controller = new AbortController(); request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 35000);
    const sent = question.trim();
    setPending(true); setError("");
    try {
      const reply = await accountRequest<Reply>("/support/assistant", { method: "POST", signal: controller.signal,
        body: JSON.stringify({ question: sent, history: [...(selected ? [selected.title] : []), ...messages.map(row => row.question)].slice(-3) }) });
      if (request.current !== controller) return;
      setMessages(rows => [...rows.slice(-4), { question: sent, ...reply }]); setQuestion(""); setSelected(null);
    } catch (cause) {
      if (request.current === controller) setError(cause instanceof Error ? cause.message : "답변을 받지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setPending(false); }
    }
  }
  return <>
    <button type="button" className="service-help-trigger" aria-label="이용 안내 열기" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H5l-3 2v-10a9 9 0 0 1 18 0Z" /><path d="M8.5 8.5a3 3 0 0 1 5.8 1c0 2-2.8 2-2.8 3.5M11.5 15.5h.01" /></svg>
    </button>
    {open && <Modal title="모여용 이용 도우미" className="service-help-dialog" onClose={close}>
      <p>어떤 이용 방법이 궁금한가요?</p>
      <div className="service-help-topics" aria-label="궁금한 항목 선택">
        {serviceHelp.map(topic => <button key={topic.id} type="button" aria-pressed={selected?.id === topic.id} onClick={() => setSelected(topic)}>{topic.title}</button>)}
      </div>
      {selected && <div className="service-help-answer" aria-live="polite" aria-atomic="true">
        <h3>{selected.title}</h3><p>{selected.summary}</p><p className="ui-description">{selected.note}</p><Link href={selected.href} onClick={close} className="account-text-link">자세한 안내 보기 →</Link>
      </div>}
      <div className="service-help-conversation" role="log" aria-label="이용 안내 대화" aria-live="polite" aria-relevant="additions">
        {messages.map((row, index) => <div key={index} ref={index === messages.length - 1 ? latest : undefined}>
          <p className="service-help-question"><span className="sr-only">내 질문: </span>{row.question}</p>
          <div className="service-help-answer"><p>{row.answer}</p>{row.links.map(link => <Link key={link.title} href={link.href} onClick={close} className="account-text-link">{link.title} →</Link>)}</div>
        </div>)}
      </div>
      <form className="service-help-form" onSubmit={ask}>
        <label htmlFor="service-help-question">이용 방법 물어보기</label>
        <div className="service-help-compose"><input id="service-help-question" value={question} maxLength={500} disabled={pending} onChange={event => setQuestion(event.target.value)} placeholder="예: 보고서를 반려받았어요" />
          <ActionButton type="submit" label={pending ? "확인 중" : "보내기"} isDisabled={pending || !question.trim()} /></div>
        <p className="ui-description">질문은 Gemini로 전달됩니다. 개인정보는 적지 마세요.</p>
        {pending && <p role="status">이용 안내를 확인하고 있습니다.</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </Modal>}
  </>;
}
