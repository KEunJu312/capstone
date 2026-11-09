"use client";

import { useEffect, useRef, useState } from "react";
import { accountRequest } from "../lib/api";
import IssueSubmissionDraft, { type SubmissionDraft, type SubmissionDestination } from "./IssueSubmissionDraft";

type Answer = { field: "location" | "observed_on" | "request"; answer: string };
type Result = { fingerprint: string; mode: "ai" | "basic"; notice: string;
  question: { field: Answer["field"]; text: string } | null; draft: SubmissionDraft | null; destination: SubmissionDestination };
const labels = { location: "장소", observed_on: "확인 시기", request: "요청 사항" };

export default function IssueDraftAssistant({ postId, sourceVersion, available }: { postId: number; sourceVersion: number; available: boolean }) {
  const [result, setResult] = useState<Result | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]), [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const [startedVersion, setStartedVersion] = useState(sourceVersion), [dirty, setDirty] = useState(false);
  const [restart, setRestart] = useState(false);
  const [generation, setGeneration] = useState(0);
  const request = useRef<AbortController | null>(null);
  const answerInput = useRef<HTMLTextAreaElement>(null);
  const stale = result !== null && startedVersion !== sourceVersion;
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (result?.question) answerInput.current?.focus(); }, [result]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty || answer.trim()) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, answer]);

  async function generate(draftNow = false, reset = false) {
    if (request.current) return;
    const controller = new AbortController(); request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 35000);
    const next = reset ? [] : result?.question && answer.trim() ? [...answers, { field: result.question.field, answer: answer.trim() }] : answers;
    setPending(true); setError("");
    try {
      const data = await accountRequest<Result>(`/posts/${postId}/workspace/proposal/assistant`, { method: "POST", signal: controller.signal,
        body: JSON.stringify({ fingerprint: reset ? null : result?.fingerprint, answers: next, draft_now: draftNow, use_ai: available }) });
      if (controller.signal.aborted) return;
      setResult(data); setGeneration(value => value + 1); setAnswers(next); setAnswer(""); setStartedVersion(sourceVersion); setDirty(true); setRestart(false);
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); else setError("응답이 지연되고 있습니다. 입력은 유지되며 다시 시도할 수 있습니다."); }
    finally { window.clearTimeout(timeout); request.current = null; setPending(false); }
  }

  return <div className="proposal-assistant" aria-label="제출 초안 작성 도우미" aria-busy={pending}>
    {!result && <><p>글과 문제 정보를 바탕으로 정리하고, 빠진 내용만 확인합니다.</p>
      {available ? <p className="seed-description">시작하면 작성한 글·문제 정보·추가 답변을 Google Gemini로 보냅니다. 다른 주민의 댓글·사진은 보내지 않습니다. 연락처 등 개인정보는 입력하지 마세요.</p>
        : <p className="seed-description">기본 작성 도우미입니다. AI 연결 전에는 입력한 내용을 정해진 형식으로 정리합니다.</p>}</>}
    {!result && <button className="seed-button seed-button-primary" disabled={pending} onClick={() => void generate()}>{pending ? "내용 확인 중…" : "제출 초안 만들기"}</button>}
    {answers.length > 0 && <dl className="issue-brief">{answers.map(item => <div key={item.field}><dt>{labels[item.field]}</dt><dd>{item.answer}</dd></div>)}</dl>}
    {stale && <p role="status">원문이 바뀌었습니다. 아래 입력을 보관하고 다시 시작해 주세요.</p>}
    {result?.question && <form className="account-form" onSubmit={event => { event.preventDefault(); if (answer.trim()) void generate(); }}>
      <label>{result.question.text}<textarea ref={answerInput} rows={3} maxLength={2000} value={answer} disabled={pending || stale} onChange={event => setAnswer(event.target.value)} /></label>
      <div className="issue-actions"><button className="seed-button seed-button-primary" disabled={pending || stale || !answer.trim()}>답변 반영</button>
        <button type="button" className="seed-button seed-button-secondary" disabled={pending || stale} onClick={() => void generate(true)}>지금 내용으로 초안 만들기</button></div>
    </form>}
    {pending && result && <p role="status">내용을 정리하고 있습니다…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <p className="seed-description" role="status">{result.notice}</p>}
    {result?.draft && <IssueSubmissionDraft key={generation} postId={postId} fingerprint={result.fingerprint} initial={result.draft} stale={stale} onEdit={() => setDirty(true)} sourceMode="assistant" destination={result.destination} />}
    {result && !restart && <button className="account-text-link" disabled={pending} onClick={() => setRestart(true)}>처음부터 다시 작성</button>}
    {restart && <div className="issue-callout"><p>현재 답변과 편집한 초안을 비우고 다시 시작합니다.</p><div className="issue-actions"><button className="seed-button seed-button-secondary" disabled={pending} onClick={() => setRestart(false)}>계속 작성</button><button className="seed-button seed-button-secondary" disabled={pending} onClick={() => void generate(false, true)}>다시 시작</button></div></div>}
  </div>;
}
