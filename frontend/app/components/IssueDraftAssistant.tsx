"use client";
import ActionButton from "@/app/components/ActionButton";
import { TextArea } from "@astryxdesign/core/TextArea";


import { useEffect, useRef, useState } from "react";
import { accountRequest } from "../lib/api";
import IssueSubmissionDraft, { type SubmissionDraft, type SubmissionDestination } from "./IssueSubmissionDraft";
import Image from "next/image";
import Callout from "./Callout";

type Answer = { field: "location" | "situation" | "observed_on" | "request"; answer: string };
type Result = { fingerprint: string; context?: string; mode: "ai" | "basic"; notice: string;
  question: { field: Answer["field"]; text: string } | null; draft: SubmissionDraft | null; destination: SubmissionDestination };
const labels = { location: "장소", situation: "불편 내용", observed_on: "확인 시기", request: "요청 사항" };

export default function IssueDraftAssistant({ postId, sourceVersion, available, onRecordSubmission }: { postId: number; sourceVersion: number; available: boolean; onRecordSubmission?: () => void }) {
  const [result, setResult] = useState<Result | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]), [answer, setAnswer] = useState("");
  const [skipped, setSkipped] = useState<Answer["field"][]>([]);
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const [startedVersion, setStartedVersion] = useState(sourceVersion), [dirty, setDirty] = useState(false);
  const [restart, setRestart] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [prepared, setPrepared] = useState(false);
  const [kind, setKind] = useState<"auto" | "complaint" | "proposal">("auto");
  const request = useRef<AbortController | null>(null);
  const answerInput = useRef<HTMLTextAreaElement>(null);
  const restartPrompt = useRef<HTMLDivElement>(null);
  const introHeading = useRef<HTMLHeadingElement>(null);
  const stale = result !== null && startedVersion !== sourceVersion;
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (result?.question) answerInput.current?.focus(); }, [result]);
  useEffect(() => {
    if (restart) restartPrompt.current?.focus();
    else if (!result && generation > 0) introHeading.current?.focus();
  }, [restart, result, generation]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty || answer.trim()) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, answer]);

  function startOver() {
    if (request.current) return;
    setResult(null); setAnswers([]); setSkipped([]); setAnswer(""); setError(""); setDirty(false);
    setPrepared(false); setRestart(false); setKind("auto"); setStartedVersion(sourceVersion);
  }

  async function generate(skipCurrent = false) {
    if (request.current) return;
    const controller = new AbortController(); request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 35000);
    const next = !skipCurrent && result?.question && answer.trim() ? [...answers, { field: result.question.field, answer: answer.trim() }] : answers;
    const nextSkipped = skipCurrent && result?.question ? [...skipped, result.question.field] : skipped;
    setPending(true); setError("");
    try {
      const data = await accountRequest<Result>(`/posts/${postId}/workspace/proposal/assistant`, { method: "POST", signal: controller.signal,
        body: JSON.stringify({ fingerprint: result?.fingerprint ?? null, context: result?.context, answers: next, skipped_fields: nextSkipped, use_ai: available, kind }) });
      if (controller.signal.aborted) return;
      setResult(data); setPrepared(false); setGeneration(value => value + 1); setAnswers(next); setSkipped(nextSkipped); setAnswer(""); setStartedVersion(sourceVersion); setDirty(true); setRestart(false);
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); else setError("응답이 지연되고 있습니다. 입력은 유지되며 다시 시도할 수 있습니다."); }
    finally { window.clearTimeout(timeout); request.current = null; setPending(false); }
  }

  return <div className="proposal-assistant" aria-label="제출 초안 작성 도우미" aria-busy={pending}>
    {result && <ol className="proposal-progress" aria-label="초안 준비 단계">{["정보 확인", "초안 검토", "접수처 이동"].map((label, index) => <li key={label} aria-current={index === (prepared ? 2 : result?.draft ? 1 : 0) ? "step" : undefined}><span className="proposal-step-number" aria-hidden="true">{index + 1}</span>{label}</li>)}</ol>}
    {!result && <div className="proposal-intro"><div className="proposal-intro-heading"><Image className="proposal-guide-mascot" src="/mascot/adult-mission.webp" alt="" width={88} height={88} sizes="88px" /><div><h3 ref={introHeading} tabIndex={-1}>내 의견을 용인시에 전달하기</h3><p>작성한 글로 초안을 만들고, 맞는 접수처를 안내합니다.</p></div></div>
      {generation > 0 && <p role="status">다시 시작합니다. 원문을 바꾸려면 게시글이나 문제 정보를 먼저 수정하세요.</p>}
      {available ? <p className="ui-description">글과 답변은 Google Gemini로 전달됩니다. 개인정보는 제외하세요.</p>
        : <p className="ui-description">입력한 내용을 기본 서식으로 정리합니다.</p>}
      <ActionButton isDisabled={pending} isLoading={pending} onClick={() => void generate()} type="button" variant="primary" label="제출 초안 만들기" />
    </div>}
    {!result && <details className="proposal-options"><summary>접수 유형 변경</summary>
      <label htmlFor={`proposal-kind-${postId}`}>접수 유형</label> <select id={`proposal-kind-${postId}`} value={kind} disabled={pending} onChange={event => setKind(event.target.value as typeof kind)}>
        <option value="auto">글 내용으로 추천</option><option value="complaint">일반 민원 · 현장 확인과 보수</option><option value="proposal">시민제안 · 정책과 제도 개선</option>
      </select>
      <p className="ui-description">보수·확인은 일반 민원, 정책·제도 개선은 시민제안입니다.</p>
    </details>}
    {stale && <p role="status">원문이 바뀌었습니다. 필요한 내용을 보관한 뒤 ‘처음부터 다시 작성’을 눌러 주세요.</p>}
    {result?.question && <form className="proposal-question" onSubmit={event => { event.preventDefault(); if (answer.trim()) void generate(); }}>
      <p className="question-caption">{labels[result.question.field]}만 더 확인할게요</p>
      <TextArea label={result.question.text} description="원문에서 확인하지 못한 정보입니다. 모르면 건너뛸 수 있습니다." ref={answerInput} rows={3} maxLength={2000} value={answer} isDisabled={pending || stale} onChange={value => setAnswer(value)} />
      <div className="issue-actions"><ActionButton className="ui-button ui-button-primary" isDisabled={pending || stale || !answer.trim()} type="submit" variant="primary" label="계속" />
        <ActionButton type="button" variant="secondary" isDisabled={pending || stale} onClick={() => void generate(true)} label="건너뛰기" /></div>
    </form>}
    {pending && result && <p role="status">내용을 정리하고 있습니다…</p>}
    {error && <Callout tone="error">{error}</Callout>}
    {result?.mode === "basic" && <Callout tone="info">{result.notice}</Callout>}
    {result?.draft && <IssueSubmissionDraft key={generation} postId={postId} fingerprint={result.fingerprint} initial={result.draft} stale={stale} onEdit={() => setDirty(true)} sourceMode="assistant" destination={result.destination} onRecordSubmission={onRecordSubmission} onPrepared={setPrepared} />}
    {result && !restart && <button type="button" className="account-text-link" disabled={pending} onClick={() => setRestart(true)}>처음부터 다시 작성</button>}
    {restart && <div className="issue-callout" ref={restartPrompt} tabIndex={-1} role="group" aria-label="초안 다시 시작 확인"><p>현재 답변과 편집한 초안을 비우고 다시 시작합니다.</p><div className="issue-actions"><ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={() => setRestart(false)} type="button" variant="secondary" label="계속 작성" /><ActionButton className="ui-button ui-button-secondary" isDisabled={pending} onClick={startOver} type="button" variant="secondary" label="다시 시작" /></div></div>}
  </div>;
}
