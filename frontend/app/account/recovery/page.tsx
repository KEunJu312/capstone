"use client";
import ActionButton from "@/app/components/ActionButton";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PASSWORD_PATTERN, PASSWORD_HELP } from "../../lib/password";
import IdentityVerification from "../../components/IdentityVerification";
import FoundAccount from "../../components/FoundAccount";
import type { VerificationResult } from "../../lib/identity";
import SupportFrame from "../../components/SupportFrame";
import { accountRequest } from "../../lib/api";

export default function RecoveryPage() {
  const [method, setMethod] = useState("email");
  const [email, setEmail] = useState(""), [challenge, setChallenge] = useState(""), [code, setCode] = useState(""), [password, setPassword] = useState(""), [confirmation, setConfirmation] = useState("");
  const [phoneEnabled, setPhoneEnabled] = useState(false), [resetTicket, setResetTicket] = useState(""), [phoneResult, setPhoneResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  useEffect(() => {
    accountRequest<{ email_enabled: boolean; phone_enabled: boolean }>("/account/verification-options").then(data => { setPhoneEnabled(data.phone_enabled); }).catch(error => setError(error.message));
    if (new URLSearchParams(window.location.search).get("method") === "phone") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume the external identity redirect once; this state cannot be read during SSR.
      setMethod("phone"); setResetTicket(sessionStorage.getItem("phone-reset-ticket") || "");
      try { setPhoneResult(JSON.parse(sessionStorage.getItem("phone-recovery-result") || "null")); } catch {}
      sessionStorage.removeItem("phone-recovery-result"); window.history.replaceState(null, "", "/account/recovery");
    }
  }, []);
  return <SupportFrame title="비밀번호 재설정" backHref="/login"><section className="ui-panel account-form auth-recovery">
    <div className="ui-tabs" role="group" aria-label="본인확인 방법"><button type="button" aria-pressed={method === "email"} onClick={() => setMethod("email")}>가입 이메일</button><button type="button" aria-pressed={method === "phone"} onClick={() => setMethod("phone")}>휴대폰 본인확인</button></div>
    {done ? <><p role="status" className="account-success ui-callout">비밀번호를 재설정했습니다. 새 비밀번호로 로그인해 주세요.</p><Link href="/login" className="ui-button ui-button-primary">로그인</Link></> : method === "phone" ? <>
      <p className="ui-description">기존 계정에서 본인확인한 명의로 인증한 뒤 새 비밀번호를 설정할 수 있습니다.</p>
      <IdentityVerification purpose="RESET_PASSWORD" disabled={!phoneEnabled || busy} onComplete={data => { setPhoneResult(data); setResetTicket(data.reset_ticket || ""); if (data.reset_ticket) sessionStorage.setItem("phone-reset-ticket", data.reset_ticket); }} />
      {!phoneEnabled && <p className="ui-description">휴대폰 본인확인 서비스 준비 중입니다.</p>}
      {phoneResult && <div role="status"><p>{phoneResult.message}</p>{phoneResult.account && <FoundAccount account={phoneResult.account} />}</div>}
      {resetTicket && <form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(""); try {
        if (password !== confirmation) throw new Error("비밀번호 확인이 일치하지 않습니다.");
        await accountRequest("/account/recovery/phone/reset", { method: "POST", body: JSON.stringify({ ticket: resetTicket, new_password: password }) });
        sessionStorage.removeItem("phone-reset-ticket"); setResetTicket(""); localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); setPassword(""); setConfirmation(""); setDone(true);
      } catch (error) { setError((error as Error).message); } finally { setBusy(false); } }}>
        <label>새 비밀번호<input type="password" required autoComplete="new-password" minLength={10} maxLength={20} pattern={PASSWORD_PATTERN} title={PASSWORD_HELP} value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>새 비밀번호 확인<input type="password" required autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <p className="ui-description">{PASSWORD_HELP}. 본인확인 후 5분 안에 저장해 주세요.</p><ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label="새 비밀번호 저장" />
      </form>}
    </> : <>
      <form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(""); try { const data = await accountRequest<{ challenge_id: string; message: string }>("/account/password-reset/request", { method: "POST", body: JSON.stringify({ email }) }); setChallenge(data.challenge_id); setMessage(data.message); } catch (error) { setError((error as Error).message); } finally { setBusy(false); } }}>
        <label>가입한 이메일<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label><ActionButton isDisabled={busy} className="ui-button ui-button-secondary" type="submit" variant="secondary" label="인증번호 받기" />
      </form>
      {challenge && <form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(""); try {
        if (password !== confirmation) throw new Error("비밀번호 확인이 일치하지 않습니다.");
        await accountRequest("/account/password-reset/confirm", { method: "POST", body: JSON.stringify({ challenge_id: challenge, code, new_password: password }) });
        localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); setPassword(""); setConfirmation(""); setDone(true);
      } catch (error) { setError((error as Error).message); } finally { setBusy(false); } }}>
        <label>인증번호 (5분 이내)<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value)} /></label>
        <label>새 비밀번호<input type="password" autoComplete="new-password" minLength={10} maxLength={20} pattern={PASSWORD_PATTERN} title={PASSWORD_HELP} required value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>새 비밀번호 확인<input type="password" autoComplete="new-password" required value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <p className="ui-description">{PASSWORD_HELP}. 인증번호는 한 번만 사용할 수 있습니다.</p>
        <ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label="새 비밀번호 저장" />
      </form>}
    </>}
    {message && !done && <p role="status" className="ui-description">{message}</p>}{error && <p role="alert" className="ui-callout ui-callout-danger">{error}</p>}
  </section></SupportFrame>;
}
