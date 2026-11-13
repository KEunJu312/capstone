"use client";
import ActionButton from "@/app/components/ActionButton";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SupportFrame from "../../components/SupportFrame";
import Callout from "../../components/Callout";
import { useToast } from "../../components/ToastContext";
import { accountRequest } from "../../lib/api";

const reasons = [["NOT_USING", "이용 빈도가 줄었어요"], ["CONTENT", "원하는 콘텐츠가 부족해요"], ["INCONVENIENT", "서비스 이용이 불편해요"], ["PRIVACY", "개인정보가 걱정돼요"], ["OTHER", "기타"]];

export default function WithdrawPage() {
  const router = useRouter();
  const { confirmAction, showToast } = useToast();
  const [reason, setReason] = useState(""), [detail, setDetail] = useState(""), [confirmation, setConfirmation] = useState("");
  const [acknowledged, setAcknowledged] = useState(false), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    accountRequest("/users/me").then(() => setReady(true)).catch(error => setError(error.message));
  }, [router]);
  return <SupportFrame title="회원 탈퇴" backHref="/support">
    <form className="ui-panel account-form" onSubmit={async event => {
      event.preventDefault();
      if (busy || !ready) return;
      setBusy(true); setError("");
      try {
        if (!(await confirmAction("삭제된 계정과 활동 정보는 복구할 수 없으며, 30일간 재가입할 수 없습니다. 탈퇴하시겠습니까?", { title: "회원 탈퇴", confirmLabel: "탈퇴하기", danger: true }))) return;
        await accountRequest("/users/me", { method: "DELETE", body: JSON.stringify({ reason, detail: reason === "OTHER" ? detail : "", acknowledged, confirmation }) });
        localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed"));
        showToast("회원 탈퇴가 완료되었습니다.", "info"); router.replace("/");
      } catch (error) { setError((error as Error).message); }
      finally { setBusy(false); }
    }}>
      <Callout title="탈퇴 전에 확인해주세요" tone="warning">
        <ul className="list-disc pl-5 space-y-2">
          <li>계정 정보와 프로필 사진, 작성한 게시물·댓글·사진이 삭제됩니다.</li>
          <li>주최 활동과 신청·인증 내역, 문의 내역, 스크랩·알림이 삭제됩니다.</li>
          <li>보유 포인트와 쿠폰은 소멸하며 복구할 수 없습니다.</li>
          <li>같은 이메일 또는 소셜 계정으로는 탈퇴 시각부터 30일간 재가입할 수 없습니다.</li>
        </ul>
      </Callout>
      <fieldset className="space-y-3" disabled={busy}><legend className="font-bold mb-3">탈퇴 사유를 선택해주세요</legend>
        {reasons.map(([value, label]) => <label key={value} className="account-checkbox"><input type="radio" name="reason" value={value} required checked={reason === value} onChange={() => setReason(value)} />{label}</label>)}
        {reason === "OTHER" && <label>기타 사유<textarea required maxLength={500} rows={4} value={detail} onChange={event => setDetail(event.target.value)} placeholder="개선할 점을 알려주세요. 전화번호·비밀번호 등 개인정보는 적지 마세요." /></label>}
      </fieldset>
      <p className="ui-description">재가입 제한용 식별 해시와 마스킹 계정은 30일간 보관 후 제거합니다. 탈퇴 회원 번호·사유·처리 일시는 서비스 개선용 기록으로 남으며 관리자만 확인할 수 있습니다. 운영 공지·관리자 답변·포인트 집계는 계정 연결을 제거해 유지합니다.</p>
      <label className="account-checkbox"><input type="checkbox" required checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} disabled={busy} />삭제 항목, 탈퇴 기록 보관 및 30일 재가입 제한을 확인했습니다.</label>
      <label>확인을 위해 ‘탈퇴’를 입력해주세요<input required value={confirmation} onChange={event => setConfirmation(event.target.value)} pattern="탈퇴" autoComplete="off" disabled={busy} /></label>
      {error && <Callout tone="error">{error}</Callout>}
      <ActionButton className="ui-button ui-button-danger" isDisabled={!ready || busy || !reason || !acknowledged || confirmation !== "탈퇴" || (reason === "OTHER" && !detail.trim())} type="submit" variant="destructive" label={busy ? "탈퇴 처리 중..." : "회원 탈퇴하기"} />
    </form>
  </SupportFrame>;
}
