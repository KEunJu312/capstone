"use client";
import { useState } from "react";
import { accountRequest } from "../lib/api";
import { useToast } from "./ToastContext";
import ReportAttachment from "./ReportAttachment";
import { ActivityRewardReport, pointsForMinutes } from "../lib/activity-rewards";

const koreanInput = (value?: string | null) => value ? new Date(new Date(value).getTime() + 9 * 3600000).toISOString().slice(0, 16) : "";

export default function ActivityCertificationForm({ volunteerId, revision, content = "", attachment, reason, reward, onSaved, onCancel }: {
  volunteerId: number; revision?: number | null; content?: string | null; attachment?: string | null;
  reason?: string | null; reward?: ActivityRewardReport; onSaved: () => void; onCancel: () => void;
}) {
  const [text, setText] = useState(content || "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [start, setStart] = useState(koreanInput(reward?.activity_started_at));
  const [end, setEnd] = useState(koreanInput(reward?.activity_ended_at));
  const [breaks, setBreaks] = useState(reward?.break_minutes || 0);
  const timed = reward?.reward_policy === "TIME_V2" || (reward?.reward_policy === "TIME_V1" && (reward.reward_point || 0) > 0);
  const minutes = start && end ? Math.floor((Date.parse(`${end}+09:00`) - Date.parse(`${start}+09:00`)) / 60000) - breaks : 0;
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
    if (timed) {
      if (!start || !end || minutes <= 0 || minutes > 480) { setError("휴게시간을 제외한 실제 참여 시간을 1분~8시간으로 입력해 주세요."); setBusy(false); return; }
      data.append("activity_started_at", new Date(`${start}+09:00`).toISOString());
      data.append("activity_ended_at", new Date(`${end}+09:00`).toISOString());
      data.append("break_minutes", String(breaks));
    }
    try {
      await accountRequest(`/volunteers/${volunteerId}/certifications`, { method: revision ? "PUT" : "POST", body: data, signal: AbortSignal.timeout(60000) });
      showToast(revision ? "수정본을 제출했습니다." : "보고서를 제출했습니다.", "success"); onSaved();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="report-form account-form mt-5 space-y-4">
    {reason && <p className="ui-callout ui-callout-danger">반려 사유: {reason}</p>}
    {timed && <fieldset className="activity-time-fields"><legend>실제 참여 시간 · 한국 시간</legend>
      <label>시작<input type="datetime-local" required value={start} disabled={busy} onChange={e => setStart(e.target.value)} /></label>
      <label>종료<input type="datetime-local" required value={end} disabled={busy} onChange={e => setEnd(e.target.value)} /></label>
      <label>휴게시간 (분)<input type="number" required min={0} max={1440} value={breaks} disabled={busy} onChange={e => setBreaks(Number(e.target.value))} /></label>
      <p className="ui-description">{minutes > 0 ? `실제 활동 ${minutes}분 · 심사 후 최대 ${Math.min(pointsForMinutes(minutes), reward?.reward_policy === "TIME_V2" ? 150 : reward?.reward_point || 0)}P` : "본인이 실제 참여한 시간을 입력해 주세요."}</p>
    </fieldset>}
    <label htmlFor={`report-file-${volunteerId}`}>보고서 또는 사진<input id={`report-file-${volunteerId}`} type="file" accept=".pdf,.docx,.hwp,.hwpx,.jpg,.jpeg,.png,.webp" disabled={busy} onChange={event => setFile(event.target.files?.[0] || null)} /></label>
    <p className="ui-description">PDF·Word(DOCX)·한글(HWP/HWPX) 10MB, 사진 5MB까지 첨부할 수 있습니다.</p>
    {attachment && <ReportAttachment src={attachment} />}
    <label htmlFor={`report-content-${volunteerId}`}>보고 내용{file || attachment ? " (선택)" : ""}<textarea id={`report-content-${volunteerId}`} value={text} maxLength={5000} rows={4} disabled={busy} onChange={event => setText(event.target.value)} placeholder="활동 내용과 결과를 적어 주세요. 보고서 파일에 작성했다면 비워둘 수 있습니다." /></label>
    {error && <div role="alert" className="ui-callout ui-callout-danger"><p>{error}</p><button type="button" className="account-text-link" onClick={onSaved}>최신 상태 확인</button></div>}
    <div className="issue-actions justify-end"><button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={onCancel}>취소</button><button type="submit" className="ui-button ui-button-primary" disabled={busy}>{busy ? "제출 중…" : revision ? "수정본 제출" : "보고서 제출"}</button></div>
  </form>;
}
