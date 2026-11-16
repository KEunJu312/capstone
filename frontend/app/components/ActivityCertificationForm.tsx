"use client";
import { useState } from "react";
import { accountRequest } from "../lib/api";
import { useToast } from "./ToastContext";
import ReportAttachment from "./ReportAttachment";

export default function ActivityCertificationForm({ volunteerId, revision, content = "", attachment, reason, onSaved, onCancel }: {
  volunteerId: number; revision?: number | null; content?: string | null; attachment?: string | null;
  reason?: string | null; onSaved: () => void; onCancel: () => void;
}) {
  const [text, setText] = useState(content || "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { showToast } = useToast();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!text.trim() && !file && !attachment) { setError("보고 내용을 작성하거나 파일을 첨부해 주세요."); return; }
    const limit = file && /\.(png|jpe?g|webp)$/i.test(file.name) ? 5 : 10;
    if (file && file.size > limit * 1024 * 1024) { setError(`파일 크기는 ${limit}MB 이하여야 합니다.`); return; }
    setBusy(true); setError("");
    const data = new FormData(); data.append("content", text.trim());
    if (file) data.append("file", file);
    if (revision) data.append("revision", String(revision));
    try {
      await accountRequest(`/volunteers/${volunteerId}/certifications`, { method: revision ? "PUT" : "POST", body: data, signal: AbortSignal.timeout(60000) });
      showToast(revision ? "수정본을 제출했습니다." : "보고서를 제출했습니다.", "success"); onSaved();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="report-form account-form mt-5 space-y-4">
    {reason && <p className="ui-callout ui-callout-danger">반려 사유: {reason}</p>}
    {revision && <p className="ui-description">수정본은 다시 심사합니다. 이미 받은 포인트는 중복 지급되지 않습니다.</p>}
    <label htmlFor={`report-file-${volunteerId}`}>보고서 또는 사진<input id={`report-file-${volunteerId}`} type="file" accept=".pdf,.docx,.hwp,.hwpx,.jpg,.jpeg,.png,.webp" disabled={busy} onChange={event => setFile(event.target.files?.[0] || null)} /></label>
    <p className="ui-description">PDF·Word(DOCX)·한글(HWP/HWPX) 10MB, 사진 5MB까지 첨부할 수 있습니다.</p>
    {attachment && <div><p className="ui-description">파일을 새로 선택하지 않으면 기존 첨부를 유지합니다.</p><ReportAttachment src={attachment} /></div>}
    <label htmlFor={`report-content-${volunteerId}`}>보고 내용{file || attachment ? " (선택)" : ""}<textarea id={`report-content-${volunteerId}`} value={text} maxLength={5000} rows={4} disabled={busy} onChange={event => setText(event.target.value)} placeholder="활동 내용과 결과를 적어 주세요. 보고서 파일에 작성했다면 비워둘 수 있습니다." /></label>
    {error && <p role="alert" className="ui-callout ui-callout-danger">{error}</p>}
    <div className="issue-actions justify-end"><button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={onCancel}>취소</button><button type="submit" className="ui-button ui-button-primary" disabled={busy}>{busy ? "제출 중…" : revision ? "수정본 제출" : "보고서 제출"}</button></div>
  </form>;
}
