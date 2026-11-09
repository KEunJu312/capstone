"use client";

import { useRef, useState } from "react";
import { accountRequest } from "../lib/api";

export type SubmissionDraft = { title: string; body: string; request_is_default: boolean };
export type SubmissionDestination = { kind: "complaint" | "proposal"; title: string; url: string; reason: string;
  form?: { name: string; version: string; source_url: string; download_url: string } };

export default function IssueSubmissionDraft({ postId, fingerprint, initial, stale, onEdit, sourceMode = "review", destination }: {
  postId: number; fingerprint: string; initial: SubmissionDraft; stale: boolean; onEdit: () => void;
  sourceMode?: "review" | "assistant"; destination?: SubmissionDestination;
}) {
  const [title, setTitle] = useState(initial.title), [body, setBody] = useState(initial.body);
  const [reviewed, setReviewed] = useState(false), [pending, setPending] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const valid = Boolean(title.trim() && body.trim() && title.length <= 200 && body.length <= 20000);
  function edited() { setReviewed(false); setNotice(""); onEdit(); }
  async function exportText(kind: "title" | "body" | "file") {
    if (pending || stale || !reviewed || !valid) return;
    setPending(true); setError(""); setNotice("");
    try {
      const result = await accountRequest<{ title: string; body: string; text: string }>(`/posts/${postId}/workspace/proposal/submission-text`, {
        method: "POST", body: JSON.stringify({ fingerprint, title, body, ...(sourceMode === "assistant" ? { source_mode: sourceMode } : {}) }),
      });
      if (kind === "file") {
        const url = URL.createObjectURL(new Blob(["\uFEFF", result.text], { type: "text/plain;charset=utf-8" }));
        const link = document.createElement("a"); link.href = url; link.download = `생활의견_${postId}_제출초안.txt`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNotice("제출용 파일을 내려받았습니다.");
      } else {
        try {
          await navigator.clipboard.writeText(result[kind]);
          setNotice(`${kind === "title" ? "제목" : "본문"}을 복사했습니다. 접수 사이트의 해당 칸에 붙여넣으세요.`);
        } catch {
          bodyInput.current?.focus();
          setError("자동 복사가 차단되었습니다. 제목이나 본문을 직접 선택해 복사하거나 파일을 내려받으세요.");
        }
      }
    } catch (e) { setError((e as Error).message); setReviewed(false); }
    finally { setPending(false); }
  }
  return <section className="submission-draft" aria-label="제출용 문안">
    {sourceMode === "review" && <p>작성한 글과 문제 정보를 정리했습니다. 내용은 여기서 바로 고칠 수 있습니다.</p>}
    {destination?.form && <p className="seed-description">용인시 제안서의 내용 항목에 맞춰 정리했습니다. 신청인 정보와 서명은 공식 접수 화면이나 서식에 직접 작성합니다.</p>}
    {initial.request_is_default && <p className="seed-description">요청 사항은 ‘현장 확인과 개선 검토’로 넣었습니다. 원하는 조치가 있다면 구체적으로 바꾸세요.</p>}
    <fieldset disabled={pending} className="account-form">
      <label>제출 제목<input value={title} onChange={e => { setTitle(e.target.value); edited(); }} /></label>
      <label>제출 본문<textarea ref={bodyInput} rows={10} value={body} onChange={e => { setBody(e.target.value); edited(); }} /></label>
      <p className="seed-description">모여용 편집 한도: 제목 {title.length.toLocaleString()}/200자 · 본문 {body.length.toLocaleString()}/20,000자. 접수 사이트의 제한은 제출 화면에서 확인합니다.</p>
      {stale && <p role="status">원문이 바뀌었습니다. 입력을 파일 외부에 보관한 뒤 초안을 다시 불러오세요.</p>}
      <label className="account-checkbox"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />내용을 확인하고 연락처·주민번호 등 개인정보를 제외했습니다.</label>
      <div className="issue-actions">
        <button className="seed-button seed-button-secondary" disabled={!reviewed || !valid || stale} onClick={() => void exportText("title")}>제목 복사</button>
        <button className="seed-button seed-button-primary" disabled={!reviewed || !valid || stale} onClick={() => void exportText("body")}>본문 복사</button>
        <button className="seed-button seed-button-secondary" disabled={!reviewed || !valid || stale} onClick={() => void exportText("file")}>제출용 파일 (.txt)</button>
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="submission-destination">
      <h4>{destination?.kind === "proposal" ? "정책·제도 개선은 시민제안 안내를 확인합니다" : "생활 불편은 국민신문고로 접수합니다"}</h4>
      {destination && <p>{destination.reason}</p>}
      <ol><li>접수 사이트에서 본인인증을 진행합니다.</li><li>제목·본문을 붙여넣고 발생 지역과 처리기관을 확인합니다. 용인시 소관이면 용인시를 선택합니다.</li><li>연락처·답변 수신 방법과 사진 등 증빙은 접수 사이트에서 직접 입력·첨부합니다.</li></ol>
      <a className="seed-button seed-button-primary" href={destination?.url || "https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do"} target="_blank" rel="noopener noreferrer">{destination?.title || "용인시 민원신청 안내"} ↗</a>
      {destination?.form && <details><summary>공식 제안서 서식 내려받기</summary>
        <p>{destination.form.name} · {destination.form.version}</p>
        <div className="issue-actions"><a className="seed-button seed-button-secondary" href={destination.form.download_url} download>용인시 제안서 원본 (.hwp)</a>
          <a className="account-text-link" href={destination.form.source_url} target="_blank" rel="noopener noreferrer">국가법령정보센터 서식 출처 ↗</a></div>
        <p className="seed-description">개요·현황 및 문제점·개선방안·기대효과·조치사항을 해당 칸에 옮깁니다. 인적사항·수상 여부·서명은 본인이 확인합니다. 댓글 참여자가 자동으로 공동제안자가 되지는 않습니다.</p>
      </details>}
      <p className="seed-description">이곳에서는 접수되지 않습니다. 제출한 뒤 아래 ‘기관 제출·답변 기록’에 진행 내용을 남기세요.</p>
      {destination?.kind === "proposal" ? <details><summary>생활 불편 해결을 요청하고 싶다면</summary>
        <p>현장 확인·보수 등 특정 조치를 요청하는 내용은 일반 민원으로 접수합니다.</p>
        <a className="account-text-link" href="https://www.yongin.go.kr/user/web/yicvplReq/BD_selectYicvplReq.do" target="_blank" rel="noopener noreferrer">용인시 민원신청 안내 ↗</a>
      </details> : <details><summary>정책·제도 개선을 제안하고 싶다면</summary>
        <p>단순 불편 신고와 구분해 시민제안 안내를 확인하세요. 현황·문제점, 개선방안, 기대효과를 정리하면 검토에 도움이 됩니다. 다른 주민의 의견을 넣을 때는 아래 공동 검토에서 출처와 우려를 확인하세요.</p>
        <a className="account-text-link" href="https://www.yongin.go.kr/citizen/proposal/BD_selectProposalReq.do?mCode=PC001" target="_blank" rel="noopener noreferrer">용인시 시민제안 안내 ↗</a>
      </details>}
      <details><summary>제출 전 확인할 것</summary>
        <p>사진 속 얼굴·차량번호 등 불필요한 개인정보를 가리고, 날짜·장소가 맞는지 확인하세요. 제목·본문의 글자 수와 파일 형식·용량은 접수 사이트 기준을 따릅니다. 내려받는 파일은 한글을 보존하는 UTF-8 텍스트입니다.</p>
        <p>텍스트 초안은 제출 준비용이며, 별도로 제공하는 HWP는 공식 서식 원본입니다. 실제 접수 화면의 필수 항목을 최종 확인하세요. 긴급한 위험은 112·119로 신고하세요.</p>
      </details>
    </div>
  </section>;
}
