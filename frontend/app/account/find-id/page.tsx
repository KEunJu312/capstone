"use client";
import ActionButton from "@/app/components/ActionButton";

import { useEffect, useState } from "react";
import SupportFrame from "../../components/SupportFrame";
import IdentityVerification from "../../components/IdentityVerification";
import FoundAccount from "../../components/FoundAccount";
import { accountRequest } from "../../lib/api";
import type { VerificationResult } from "../../lib/identity";

export default function FindIdPage() {
  const [method, setMethod] = useState("email"), [options, setOptions] = useState({ email_enabled: false, phone_enabled: false });
  const [email, setEmail] = useState(""), [challenge, setChallenge] = useState(""), [code, setCode] = useState("");
  const [result, setResult] = useState<VerificationResult | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  useEffect(() => {
    accountRequest<typeof options>("/account/verification-options").then(setOptions).catch(error => setError(error.message));
    if (new URLSearchParams(window.location.search).get("verified")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore and consume the external redirect result only after browser mount.
      try { setResult(JSON.parse(sessionStorage.getItem("found-account") || "null")); } catch {}
      sessionStorage.removeItem("found-account"); window.history.replaceState(null, "", "/account/find-id");
    }
  }, []);
  async function perform(action: () => Promise<void>) { setBusy(true); setError(""); setMessage(""); try { await action(); } catch (error) { setError((error as Error).message); } finally { setBusy(false); } }
  return <SupportFrame title="아이디 찾기" backHref="/login"><section className="ui-panel account-form auth-recovery">
    <p className="ui-description">모여용 아이디는 가입 이메일입니다. 가입한 이메일을 확인하거나, 기존에 본인확인한 휴대폰으로 가입 정보를 찾아보세요.</p>
    <div className="ui-tabs" role="group" aria-label="아이디 확인 방법"><button type="button" aria-pressed={method === "email"} onClick={() => { setMethod("email"); setResult(null); }}>가입 이메일 인증</button><button type="button" aria-pressed={method === "phone"} onClick={() => { setMethod("phone"); setResult(null); }}>휴대폰 본인확인</button></div>
    {method === "phone" ? <><p className="ui-description">가입 이메일이 기억나지 않으면 기존에 본인확인한 명의로 인증해 주세요. 소셜 계정은 가입한 로그인 방식도 안내합니다.</p><IdentityVerification purpose="FIND_ID" disabled={!options.phone_enabled} onComplete={setResult} />{!options.phone_enabled && <p className="ui-description">휴대폰 본인확인 서비스 준비 중입니다.</p>}</> : <>
      <form onSubmit={event => { event.preventDefault(); void perform(async () => { const data = await accountRequest<{ challenge_id: string; message: string }>("/account/recovery/email/request", { method: "POST", body: JSON.stringify({ email }) }); setChallenge(data.challenge_id); setResult(null); setMessage(data.message); }); }}>
        <label>가입할 때 사용한 이메일<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => { setEmail(event.target.value); setChallenge(""); setCode(""); setResult(null); }} /></label><ActionButton className="ui-button ui-button-secondary" isDisabled={busy} type="submit" variant="secondary" label="인증번호 받기" />
      </form>
      {challenge && <form onSubmit={event => { event.preventDefault(); void perform(async () => { const data = await accountRequest<VerificationResult>("/account/recovery/email/confirm", { method: "POST", body: JSON.stringify({ challenge_id: challenge, code }) }); setResult(data); setChallenge(""); setCode(""); }); }}><label>이메일 인증번호<input required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)} /></label><ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label="가입 정보 확인" /></form>}
    </>}
    {result && <div role="status"><p>{result.message}</p>{result.account && <FoundAccount account={result.account} />}</div>}
    {error && <p role="alert" className="ui-callout ui-callout-danger">{error}</p>}{message && <p role="status" className="ui-description">{message}</p>}
  </section></SupportFrame>;
}
