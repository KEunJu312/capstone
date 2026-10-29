"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { completeIdentity, saveRecoveryResult, type IdentityState } from "../../../lib/identity";

export default function IdentityCallback() {
  const started = useRef(false);
  const [message, setMessage] = useState("본인확인 결과를 확인하고 있습니다.");
  const [error, setError] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const query = new URLSearchParams(window.location.search);
    const id = query.get("identityVerificationId");
    const fail = (message: string) => { setError(true); setMessage(message); };
    if (query.has("code")) { fail("본인확인이 취소되었거나 실패했습니다. 계정 정보에서 다시 시도해 주세요."); return; }
    let state: IdentityState | null = null;
    try { state = JSON.parse(sessionStorage.getItem("portone-identity") || "null"); } catch {}
    if (!id || !/^[a-f0-9]{32}$/.test(id) || state?.id !== id || !["LINK", "FIND_ID", "RESET_PASSWORD"].includes(state.purpose)) {
      fail("본인확인 요청을 확인할 수 없습니다. 시작한 브라우저의 계정 정보에서 다시 시도해 주세요."); return;
    }
    const pending = state;
    completeIdentity(pending)
      .then(data => { sessionStorage.removeItem("portone-identity"); setMessage(data.message); if (pending.purpose !== "LINK") window.location.replace(saveRecoveryResult(data, pending.purpose)); })
      .catch(error => fail(error.message));
  }, []);
  return <main className="seed-page identity-result-page"><section className="seed-panel account-form"><h1 className="text-xl font-bold">본인확인</h1>
    <p role={error ? "alert" : "status"}>{message}</p><Link href="/mypage?tab=ACCOUNT" className="seed-button seed-button-secondary">계정 정보로 돌아가기</Link>
  </section></main>;
}
