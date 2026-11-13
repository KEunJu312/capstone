"use client";
import ActionButton from "@/app/components/ActionButton";


import { useEffect, useId, useRef, useState } from "react";
import { accountRequest } from "../lib/api";
import Callout from "./Callout";

export type SubmissionDraft = { title: string; body: string; request_is_default: boolean };
export type SubmissionDestination = { kind: "complaint" | "proposal"; title: string; url: string; reason: string;
  form?: { name: string; version: string; source_url: string; download_url: string } };

export default function IssueSubmissionDraft({ postId, fingerprint, initial, stale, onEdit, sourceMode = "review", destination, onRecordSubmission, onPrepared }: {
  postId: number; fingerprint: string; initial: SubmissionDraft; stale: boolean; onEdit: () => void;
  sourceMode?: "review" | "assistant"; destination?: SubmissionDestination; onRecordSubmission?: () => void; onPrepared?: (ready: boolean) => void;
}) {
  const fieldId = useId();
  const [title, setTitle] = useState(initial.title), [body, setBody] = useState(initial.body);
  const [reviewed, setReviewed] = useState(false), [pending, setPending] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState({ title: false, body: false });
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const destinationHeading = useRef<HTMLHeadingElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { onPrepared?.(ready); }, [ready, onPrepared]);
  useEffect(() => {
    if (ready) destinationHeading.current?.focus();
    else if (editing) bodyInput.current?.focus();
    else previewHeading.current?.focus();
  }, [ready, editing]);
  const valid = Boolean(title.trim() && body.trim() && title.length <= 200 && body.length <= 20000);
  function edited() { setReviewed(false); setCopied({ title: false, body: false }); setNotice(""); onEdit(); }
  async function exportText(kind: "prepare" | "title" | "body" | "file") {
    if (pending || stale || (kind !== "prepare" && !reviewed) || !valid) return;
    setPending(true); setError(""); setNotice("");
    try {
      const result = await accountRequest<{ title: string; body: string; text: string }>(`/posts/${postId}/workspace/proposal/submission-text`, {
        method: "POST", body: JSON.stringify({ fingerprint, title, body, ...(sourceMode === "assistant" ? { source_mode: sourceMode } : {}) }),
      });
      if (kind === "prepare") {
        setReviewed(true); setReady(true); setEditing(false);
      } else if (kind === "file") {
        const url = URL.createObjectURL(new Blob(["\uFEFF", result.text], { type: "text/plain;charset=utf-8" }));
        const link = document.createElement("a"); link.href = url; link.download = `생활의견_${postId}_제출초안.txt`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNotice("제출용 파일을 내려받았습니다.");
      } else {
        try {
          await navigator.clipboard.writeText(result[kind]);
          setCopied(previous => ({ ...previous, [kind]: true }));
          setNotice(`${kind === "title" ? "제목" : "본문"}을 복사했습니다. 접수 사이트의 해당 칸에 붙여넣으세요.`);
        } catch {
          setReady(false); setEditing(true); setReviewed(false);
          setError("자동 복사가 차단되었습니다. 제목이나 본문을 직접 선택해 복사하거나 파일을 내려받으세요.");
        }
      }
    } catch (e) { setError((e as Error).message); setReviewed(false); setReady(false); setEditing(true); }
    finally { setPending(false); }
  }
  return <section className="submission-draft" aria-label="제출용 문안">
    {!ready && <>
    <div className="submission-preview-heading"><h3 ref={previewHeading} tabIndex={-1}>전달할 내용을 확인하세요</h3>
      <button type="button" className="account-text-link" disabled={pending || (editing && !valid)} aria-expanded={editing} aria-controls={`${fieldId}-editor`} onClick={() => setEditing(value => !value)}>{editing ? "수정 마치기" : "내용 수정"}</button>
    </div>
    {!editing && <article className="submission-preview" aria-label="초안 미리보기"><span className="submission-kind">{destination?.kind === "proposal" ? "시민제안" : "일반 민원"} · 제출 초안</span><h5>{title}</h5><p>{body}</p></article>}
    <div id={`${fieldId}-editor`} hidden={!editing}>
    <fieldset disabled={pending} className="account-form">
      <div className="submission-field"><label htmlFor={`${fieldId}-title`}>제출 제목</label><input id={`${fieldId}-title`} aria-describedby={`${fieldId}-title-count`} value={title} onChange={e => { setTitle(e.target.value); edited(); }} /><small id={`${fieldId}-title-count`}>{title.length.toLocaleString()} / 200자</small></div>
      <div className="submission-field"><label htmlFor={`${fieldId}-body`}>제출 본문</label><textarea id={`${fieldId}-body`} aria-describedby={`${fieldId}-body-count`} ref={bodyInput} rows={10} value={body} onChange={e => { setBody(e.target.value); edited(); }} /><small id={`${fieldId}-body-count`}>{body.length.toLocaleString()} / 20,000자</small></div>
      {!valid && <p role="alert">제목은 1~200자, 본문은 1~20,000자로 입력해 주세요.</p>}
    </fieldset>
    </div>
    {initial.request_is_default && <p className="ui-description">요청 사항은 ‘현장 확인과 개선 검토’로 정리했습니다.</p>}
    {stale && <p role="status">원문이 바뀌었습니다. 입력을 별도로 보관한 뒤 초안을 다시 작성하세요.</p>}
    <p className="ui-description">사실관계와 요청 내용을 확인하고, 불필요한 개인정보는 지워 주세요.</p>
    <div className="issue-actions"><ActionButton type="button" className="ui-button ui-button-primary" isDisabled={pending || !valid || stale} onClick={() => void exportText("prepare")} variant="primary" label={pending ? "확인 중…" : "확인하고 접수처 보기"} /></div>
    </>}
    {error && <Callout tone="error">{error}</Callout>}{notice && <Callout tone="success">{notice}</Callout>}
    {ready && <div className="submission-destination">
      <h3 ref={destinationHeading} tabIndex={-1}>{destination?.kind === "proposal" ? "접수처는 용인시 시민제안입니다" : "접수처는 국민신문고입니다"}</h3>
      {stale && <p role="alert">원문이 바뀌었습니다. 초안을 다시 작성해 주세요.</p>}
      <ol className="submission-handoff" aria-label="공식 접수 방법">
        <li><span><strong>제목과 본문 복사</strong><br />아래 버튼으로 각각 복사합니다.</span></li>
        <li><span><strong>공식 접수 화면에서 붙여넣기</strong><br />본인인증 후 내용을 옮기고 필요한 사진을 첨부합니다.</span></li>
        <li><span><strong>제출 후 접수번호 보관</strong><br />모여용의 ‘접수·답변’에 기록하면 처리 과정을 이어갈 수 있습니다.</span></li>
      </ol>
      <div className="submission-copy-actions">
        <ActionButton type="button" className="ui-button ui-button-secondary" aria-label="제목 복사" isDisabled={pending || stale} onClick={() => void exportText("title")} variant="secondary" label={copied.title ? "제목 복사됨 ✓" : "제목 복사"} />
        <ActionButton type="button" className="ui-button ui-button-secondary" aria-label="본문 복사" isDisabled={pending || stale} onClick={() => void exportText("body")} variant="secondary" label={copied.body ? "본문 복사됨 ✓" : "본문 복사"} />
      </div>
      <a className="ui-button ui-button-primary" aria-disabled={stale || undefined} href={stale ? undefined : destination?.url || "https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do"} target="_blank" rel="noopener noreferrer">{destination?.title || "용인시 민원신청 안내"} ↗</a>
      <p className="ui-description">아직 접수 전입니다. 본인인증·사진 첨부·최종 제출은 공식 사이트에서 진행합니다.</p>
      <button type="button" className="account-text-link" disabled={pending} onClick={() => { setReady(false); setNotice(""); }}>초안 다시 확인</button>
      {onRecordSubmission && <button type="button" className="account-text-link" onClick={onRecordSubmission}>접수를 마쳤다면 기록 남기기</button>}
      <details><summary>서식·파일·다른 접수 방법</summary>
      <ActionButton className="ui-button ui-button-secondary" isDisabled={pending || !reviewed || !valid || stale} onClick={() => void exportText("file")} type="submit" variant="secondary" label="제출용 파일 (.txt)" />
      {destination?.form && <div className="account-form">
        <p>{destination.form.name} · {destination.form.version}</p>
        <div className="account-form"><a className="ui-button ui-button-secondary" href={destination.form.download_url} download>용인시 제안서 원본 (.hwp)</a>
          <a className="account-text-link" href={destination.form.source_url} target="_blank" rel="noopener noreferrer">국가법령정보센터 서식 출처 ↗</a></div>
        <p className="ui-description">개요·현황 및 문제점·개선방안·기대효과·조치사항을 해당 칸에 옮깁니다. 인적사항·수상 여부·서명은 본인이 확인합니다. 댓글 참여자가 자동으로 공동제안자가 되지는 않습니다.</p>
      </div>}
      {destination?.kind === "proposal" ? <div>
        <p>현장 확인·보수 등 특정 조치를 요청하는 내용은 일반 민원으로 접수합니다.</p>
        <a className="account-text-link" href="https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do" target="_blank" rel="noopener noreferrer">용인시 민원신청 안내 ↗</a>
      </div> : <div>
        <p>정책·제도 개선 아이디어는 시민제안으로 접수할 수 있습니다.</p>
        <a className="account-text-link" href="https://www.yongin.go.kr/citizen/proposal/BD_selectProposalReq.do?mCode=PC001" target="_blank" rel="noopener noreferrer">용인시 시민제안 안내 ↗</a>
      </div>}
        <p className="ui-description">사진의 얼굴·차량번호는 가리고, 첨부 형식·용량은 접수처 기준을 확인하세요. TXT는 UTF-8 초안이며 HWP는 공식 서식 원본입니다. 긴급 위험은 112·119로 신고하세요.</p>
      </details>
    </div>}
  </section>;
}
