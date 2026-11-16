"use client";
import { useState } from "react";
import Modal from "./Modal";
import { accountRequest } from "../lib/api";
import { pointsForMinutes } from "../lib/activity-rewards";

export default function ActivityRewardApproval({ activity, onClose, onApproved }: {
  activity: { id: number; title: string; capacity: number; expected_minutes?: number | null };
  onClose: () => void; onApproved: () => void;
}) {
  const [minutes, setMinutes] = useState(activity.expected_minutes || 60);
  const [note, setNote] = useState("");
  const [checks, setChecks] = useState([false, false, false]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const points = pointsForMinutes(minutes);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy || !checks.every(Boolean)) return;
    setBusy(true); setError("");
    try {
      await accountRequest(`/volunteers/${activity.id}/promote`, { method: "PATCH", body: JSON.stringify({
        expected_minutes: minutes, review_note: note.trim(), public_benefit_confirmed: checks[0], safety_confirmed: checks[1], budget_confirmed: checks[2],
      }) });
      onApproved();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <Modal title="포인트 지급 승인" onClose={onClose} busy={busy}>
    <form className="account-form" onSubmit={submit}>
      <p className="font-semibold">{activity.title}</p>
      <label>1인 예상 활동 시간 (분)<input type="number" min={30} max={480} step={1} required value={minutes} disabled={busy} onChange={e => setMinutes(Number(e.target.value))} /></label>
      <p className="ui-callout">1인 최대 {points}P · 주최자 포함 최대 {activity.capacity + 1}명<br />승인 예산 {(points * (activity.capacity + 1)).toLocaleString()}P</p>
      <label>공익성 검토 내용<textarea rows={2} maxLength={500} required value={note} disabled={busy} onChange={e => setNote(e.target.value)} placeholder="누구에게 어떤 도움이 되는지 적어 주세요. 게시물에 공개됩니다." /></label>
      {["공동 공간이나 주민에게 도움이 되는 비영리 활동입니다.", "활동 내용과 안전한 진행 방법을 확인했습니다.", "표시된 지급 예산을 확보했으며, 승인 후 조건을 변경하지 않습니다."].map((label, i) => <label className="account-checkbox" key={label}><input type="checkbox" required checked={checks[i]} disabled={busy} onChange={e => setChecks(checks.map((value, j) => j === i ? e.target.checked : value))} /><span>{label}</span></label>)}
      {error && <p role="alert" className="ui-callout ui-callout-danger">{error}</p>}
      <div className="issue-actions justify-end"><button type="button" className="ui-button ui-button-secondary" onClick={onClose} disabled={busy}>취소</button><button className="ui-button ui-button-primary" disabled={busy || !checks.every(Boolean) || !note.trim()}>{busy ? "승인 중…" : "지급 대상으로 승인"}</button></div>
    </form>
  </Modal>;
}
