"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import Modal from "./Modal";
import ActionButton from "./ActionButton";
import { accountRequest } from "../lib/api";
import { serviceHelp } from "../lib/service-help";

type Reply = { answer: string; links: { title: string; href: string }[]; suggestions?: string[]; context?: { guides: string[]; clarify: string | null } };
type Message = Partial<Reply> & { id: number; question: string; status: "pending" | "done" | "failed"; error?: string };

export default function ServiceHelp() {
  const [open, setOpen] = useState(false), [topics, setTopics] = useState(true);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null), sequence = useRef(0);
  const conversation = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (!open || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const dialog = composer.current?.closest("dialog");
    // Mobile keyboards resize the visual viewport without changing 100dvh.
    const fit = () => {
      dialog?.style.setProperty("--help-viewport-height", `${viewport.height}px`);
      dialog?.style.setProperty("--help-viewport-top", `${viewport.offsetTop}px`);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => { viewport.removeEventListener("resize", fit); viewport.removeEventListener("scroll", fit); };
  }, [open]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight;
  }, [messages, open]);
  function stop() {
    request.current?.abort(); request.current = null; setPending(false);
    setMessages(rows => rows.map(row => row.status === "pending" ? { ...row, status: "failed", error: "답변 확인을 멈췄습니다. 다시 시도할 수 있습니다." } : row));
  }
  function close() { stop(); setOpen(false); }
  function reset() { stop(); setMessages([]); setQuestion(""); setTopics(true); }
  function choose(topic: (typeof serviceHelp)[number]) {
    if (pending) return;
    setMessages(rows => [...rows.slice(-19), { id: ++sequence.current, question: topic.title, answer: topic.summary,
      links: [{ title: "자세한 안내 보기", href: topic.href }], context: { guides: [topic.id], clarify: null }, status: "done" }]);
    setTopics(false);
  }
  async function send(value: string, retryId?: number) {
    const sent = value.trim();
    if (!sent || sent.length > 500 || request.current) return;
    const controller = new AbortController(); request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 35000);
    const id = retryId ?? ++sequence.current;
    const previous = messages.filter(row => row.status === "done" && (retryId === undefined || row.id < retryId)).slice(-3);
    const history = previous.map(row => row.question);
    setMessages(rows => retryId === undefined ? [...rows.slice(-19), { id, question: sent, status: "pending" }]
      : rows.map(row => row.id === retryId ? { id, question: sent, status: "pending" } : row));
    setPending(true); setQuestion(""); setTopics(false);
    try {
      const reply = await accountRequest<Reply>("/support/assistant", { method: "POST", signal: controller.signal,
        body: JSON.stringify({ question: sent, history, context: previous.at(-1)?.context }) });
      if (request.current !== controller) return;
      setMessages(rows => rows.map(row => row.id === id ? { id, question: sent, ...reply, status: "done" } : row));
    } catch (cause) {
      if (request.current === controller) {
        setMessages(rows => rows.map(row => row.id === id ? { ...row, status: "failed", error: controller.signal.aborted ? "답변이 늦어지고 있습니다. 잠시 후 다시 시도해 주세요." : cause instanceof Error ? cause.message : "답변을 받지 못했습니다. 다시 시도해 주세요." } : row));
        setQuestion(sent);
      }
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setPending(false); }
    }
  }
  const form = <form ref={composer} className="service-help-form" onSubmit={event => { event.preventDefault(); void send(question); }}>
    <label className="sr-only" htmlFor="service-help-question">이용 방법 물어보기</label>
    <div className="service-help-compose"><textarea id="service-help-question" rows={2} value={question} maxLength={500} disabled={pending}
      onChange={event => setQuestion(event.target.value)} placeholder="모여용 이용에 관해 물어보세요"
      onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(question); } }} />
      <ActionButton type="submit" label={pending ? "확인 중" : "보내기"} isDisabled={pending || !question.trim()} /></div>
    <p className="service-help-privacy">질문은 Gemini로 전달됩니다. 개인정보는 적지 마세요.</p>
  </form>;
  return <>
    <button type="button" className="service-help-trigger" aria-label="이용 안내 열기" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Image src="/mascot/adult-help.webp" alt="" width={72} height={72} />
    </button>
    {open && <Modal title="모여용 이용 도우미" className="service-help-dialog" onClose={close} footer={form}>
      <div className="service-help-tools"><button type="button" onClick={() => setTopics(value => !value)} aria-expanded={topics}>자주 묻는 질문</button><button type="button" onClick={reset}>새 대화</button><Link href="/support/contact" onClick={close}>고객센터</Link></div>
      <div className="service-help-scroll" ref={conversation}>
        {messages.length === 0 && <div className="service-help-welcome"><Image src="/mascot/adult-help.webp" alt="" width={56} height={56} /><p>무엇이 궁금한가요?<span>이용 순서부터 막힌 부분까지 함께 찾아볼게요.</span></p></div>}
        {topics && <div className="service-help-topics" aria-label="궁금한 항목 선택">{serviceHelp.map(topic => <button key={topic.id} type="button" disabled={pending} onClick={() => choose(topic)}>{topic.title}</button>)}</div>}
        <div className="service-help-conversation" role="log" aria-label="이용 안내 대화" aria-live="polite" aria-relevant="additions text">
          {messages.map(row => <div key={row.id} className="service-help-turn">
            <p className="service-help-question"><span className="sr-only">내 질문: </span>{row.question}</p>
            <div className="service-help-reply"><Image src="/mascot/adult-help.webp" alt="모여용 도우미" width={28} height={28} />
              <div className="service-help-answer">
                {row.status === "pending" ? <p role="status" className="service-help-typing">답변을 확인하고 있어요<span aria-hidden="true"> ···</span></p>
                  : row.status === "failed" ? <><p role="alert">{row.error}</p><button type="button" className="account-text-link" disabled={pending} onClick={() => void send(row.question, row.id)}>다시 시도</button></>
                  : <><p>{row.answer}</p>{row.links?.map(link => <Link key={link.title} href={link.href} onClick={close} className="account-text-link">{link.title} →</Link>)}</>}
              </div>
            </div>
            {row.status === "done" && row.id === messages.at(-1)?.id && !!row.suggestions?.length && <div className="service-help-suggestions" aria-label="이어 물어보기">{row.suggestions.map(text => <button type="button" key={text} disabled={pending} onClick={() => void send(text)}>{text}</button>)}</div>}
          </div>)}
        </div>
      </div>
    </Modal>}
  </>;
}
