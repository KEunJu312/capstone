"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { completeIdentity, saveRecoveryResult, type IdentityState } from "../../../lib/identity";

export default function IdentityCallback() {
  const started = useRef(false);
  const [message, setMessage] = useState("본인확인 결과를 확인하고 있습니다.");
  const [error, setError] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [returnPath, setReturnPath] = useState("/mypage?tab=ACCOUNT");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const query = new URLSearchParams(window.location.search);
    const id = query.get("identityVerificationId");
    const fail = (message: string) => { setError(true); setMessage(message); };
    let state: IdentityState | null = null;
    try { state = JSON.parse(sessionStorage.getItem("portone-identity") || "null"); } catch {}
    if (state?.purpose === "SIGNUP") setReturnPath("/signup");
    if (query.has("code")) { fail("본인확인이 취소되었거나 실패했습니다. 다시 시도해 주세요."); return; }
    if (!id || !/^[a-f0-9]{32}$/.test(id) || state?.id !== id || !["LINK", "FIND_ID", "RESET_PASSWORD", "SIGNUP"].includes(state.purpose)) {
      fail("본인확인 요청을 확인할 수 없습니다. 시작한 브라우저의 계정 정보에서 다시 시도해 주세요."); return;
    }
    const pending = state;
    completeIdentity(pending)
      .then(data => {
        sessionStorage.removeItem("portone-identity"); setMessage(data.message);
        if (pending.purpose === "LINK") setCompleted(data.verified);
        if (pending.purpose === "SIGNUP") {
          if (!data.verified || !data.signup_identity_ticket) throw new Error("본인확인을 완료해야 가입할 수 있습니다.");
          sessionStorage.setItem("signup-identity-result", JSON.stringify({ ticket: data.signup_identity_ticket, expiresAt: Date.now() + 600000 }));
          window.location.replace("/signup");
        } else if (pending.purpose !== "LINK") window.location.replace(saveRecoveryResult(data, pending.purpose));
      })
      .catch(error => fail(error.message));
  }, []);
  return <div className="seed-page identity-result-page"><section className="seed-panel account-form identity-result-card"><h1 className="text-xl font-bold">{completed ? "본인인증 완료" : "본인확인"}</h1>
    <p role={error ? "alert" : "status"}>{message}</p>
    <Link href={returnPath} className="seed-button seed-button-secondary">{returnPath === "/signup" ? "회원가입으로 돌아가기" : "계정 정보로 돌아가기"}</Link>
  </section></div>;
}
