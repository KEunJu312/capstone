"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { accountRequest, readAllPages } from "../../lib/api";
import { formatApiDateTime } from "../../lib/date-time";
import { useToast } from "../../components/ToastContext";
import MemberInfoButton from "../../components/MemberInfoButton";
import ReportAttachment from "../../components/ReportAttachment";
import Modal from "../../components/Modal";
import CertificationImage from "../../components/CertificationImage";
import ServiceTitle from "../../components/ServiceTitle";

type Certification = { cert_id: number; volunteer_id: number; volunteer_title: string; user_id: number;
  user_nickname: string; user_email: string | null; can_view_member: boolean; is_report: boolean;
  content: string; image_url: string | null; created_at: string; updated_at: string | null; revision: number;
  reward_policy?: string; reward_point?: number; expected_reward?: number; activity_minutes?: number | null;
  activity_started_at?: string | null; activity_ended_at?: string | null; break_minutes?: number };

export default function CertificationReview() {
  const [rows, setRows] = useState<Certification[]>([]);
  const [tab, setTab] = useState("REPORTS");
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null), [preview, setPreview] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Certification | null>(null);
  const [rejectChoice, setRejectChoice] = useState(""), [rejectText, setRejectText] = useState("");
  const { showToast, confirmAction } = useToast();
  const [refresh, setRefresh] = useState(0);
  const [verified, setVerified] = useState<Record<number, boolean>>({});
  useEffect(() => {
    let active = true;
    readAllPages<Certification>(async page => {
      const data = await accountRequest<Certification[]>(`/users/admin/certifications?page=${page}&limit=100`, { cache: "no-store" });
      if (!Array.isArray(data)) throw new Error("심사 목록을 불러오지 못했습니다.");
      return data;
    }).then(data => { if (active) { setRows(data); setError(""); } })
      .catch(err => { if (active) setError((err as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);
  function reload() { setLoading(true); setError(""); setVerified({}); setRefresh(value => value + 1); }
  async function review(row: Certification, approve: boolean, reason = "") {
    if (busy !== null) return;
    if (!approve && !reason.trim()) return;
    if (approve && !await confirmAction("승인하면 제출자가 보고서를 수정할 수 없습니다. 승인하시겠습니까?")) return;
    setBusy(row.cert_id);
    try {
      const query = new URLSearchParams({ revision: String(row.revision), reason, time_verified: String(Boolean(verified[row.cert_id])) });
      const result = await accountRequest<{ message: string }>(`/volunteers/certifications/${row.cert_id}/${approve ? "approve" : "reject"}?${query}`, { method: "POST" });
      showToast(result.message, "success");
      setRejecting(null);
      reload();
    } catch (err) { showToast((err as Error).message, "error"); reload(); }
    finally { setBusy(null); }
  }
  const visible = rows.filter(row => row.is_report === (tab === "REPORTS"));
  return <div className="ui-page min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800"><main className="max-w-[1000px] mx-auto p-4 sm:p-6 mt-6 space-y-8">
    <section className="ui-hero"><div className="z-10"><div className="flex items-center gap-3 mb-2"><ServiceTitle icon="certification" mascot={false}>활동 인증 심사</ServiceTitle></div><p className="text-sm font-medium text-gray-500 ml-1">주최자 결과 보고서와 참여자의 활동 인증을 심사합니다.</p></div></section>
    <div className="ui-tabs admin-review-tabs" role="group" aria-label="활동 인증 보기"><button aria-pressed={tab === "REPORTS"} onClick={() => setTab("REPORTS")}>주최자 결과 보고서 ({rows.filter(row => row.is_report).length})</button><button aria-pressed={tab === "CERTS"} onClick={() => setTab("CERTS")}>참여자 개별 인증 ({rows.filter(row => !row.is_report).length})</button></div>
    {error ? <div role="alert" className="ui-callout ui-callout-danger"><p>{error}</p><button className="ui-button ui-button-secondary" onClick={reload}>다시 불러오기</button></div> : loading ? <p role="status">심사 내역을 불러오는 중입니다.</p> : !visible.length ? <p>대기 중인 내역이 없습니다.</p> : <div className="grid gap-5">{visible.map(row => <article key={row.cert_id} className="ui-panel space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><Link className="font-bold" href={`/volunteers/${row.volunteer_id}`}>{row.volunteer_title}</Link><div className="submission-author"><strong>{row.is_report ? "주최자" : "참여자"} · {row.user_nickname}</strong><span>{row.user_email || "이메일 미등록"}</span></div></div>{row.can_view_member && <MemberInfoButton userId={row.user_id} />}</div>
      {row.content?.trim() && <p className="whitespace-pre-wrap break-words">{row.content}</p>}
      {row.image_url && <ReportAttachment src={row.image_url} onPreview={() => setPreview(row.image_url)} />}
      {(row.reward_policy === "TIME_V2" || (row.reward_policy === "TIME_V1" && (row.reward_point || 0) > 0)) && <div className="ui-callout space-y-2">
        <p>{row.activity_started_at && row.activity_ended_at ? `${formatApiDateTime(row.activity_started_at)} ~ ${formatApiDateTime(row.activity_ended_at)}` : "참여 시간이 없습니다. 반려 사유에 시간 보완 요청을 남겨 주세요."}</p>
        <p>휴게 {row.break_minutes || 0}분 제외 · 실제 활동 {row.activity_minutes ?? "미입력"}분 · 승인 시 {row.expected_reward || 0}P</p>
        <label className="account-checkbox"><input type="checkbox" checked={Boolean(verified[row.cert_id])} disabled={busy !== null || !row.activity_started_at || !row.activity_ended_at} onChange={event => setVerified({ ...verified, [row.cert_id]: event.target.checked })} /><span>참여 시간·증빙을 확인했으며 같은 활동의 중복 인증이 아닙니다.</span></label>
      </div>}
      <p className="ui-description">{row.updated_at ? "최종 수정" : "제출"} · {formatApiDateTime(row.updated_at || row.created_at)}{row.revision > 1 && ` · 버전 ${row.revision}`}</p>
      <div className="issue-actions justify-end"><button type="button" className="ui-button ui-button-secondary" disabled={busy !== null} onClick={() => { setRejecting(row); setRejectChoice(""); setRejectText(""); }}>반려하기</button><button type="button" className="ui-button ui-button-primary" disabled={busy !== null || ((row.reward_policy === "TIME_V2" || (row.reward_policy === "TIME_V1" && (row.reward_point || 0) > 0)) && (!verified[row.cert_id] || !row.activity_started_at || !row.activity_ended_at))} onClick={() => void review(row, true)}>승인하기</button></div>
    </article>)}</div>}
    {preview && <Modal title="인증 사진" onClose={() => setPreview(null)}><CertificationImage src={preview} className="w-full h-auto" /></Modal>}
    {rejecting && <Modal title="반려 사유" description="제출자에게 사유가 전달되며, 반려 시점부터 7일 동안 다시 제출할 수 있습니다." busy={busy !== null} onClose={() => setRejecting(null)}>
      <form className="account-form" onSubmit={event => { event.preventDefault(); void review(rejecting, false, rejectChoice === "직접 입력" ? rejectText.trim() : rejectChoice); }}>
        <label>반려 사유 선택<select required value={rejectChoice} disabled={busy !== null} onChange={event => setRejectChoice(event.target.value)}><option value="">사유를 선택해 주세요</option>{["활동 내용 확인이 어렵습니다.", "첨부 파일이 없거나 열리지 않습니다.", "활동 내용과 첨부 자료가 일치하지 않습니다.", "직접 입력"].map(reason => <option key={reason}>{reason}</option>)}</select></label>
        {rejectChoice === "직접 입력" && <label>보완할 내용<textarea required maxLength={1000} rows={4} value={rejectText} disabled={busy !== null} onChange={event => setRejectText(event.target.value)} /></label>}
        <div className="issue-actions justify-end"><button type="button" className="ui-button ui-button-secondary" disabled={busy !== null} onClick={() => setRejecting(null)}>취소</button><button type="submit" className="ui-button ui-button-primary" disabled={busy !== null || !rejectChoice || (rejectChoice === "직접 입력" && !rejectText.trim())}>반려 확정</button></div>
      </form>
    </Modal>}
  </main></div>;
}
