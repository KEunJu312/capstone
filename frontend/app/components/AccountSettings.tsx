"use client";
import ActionButton from "@/app/components/ActionButton";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PASSWORD_PATTERN, PASSWORD_HELP } from "../lib/password";
import { useRouter } from "next/navigation";
import { accountRequest } from "../lib/api";
import { useToast } from "./ToastContext";
import IdentityVerification from "./IdentityVerification";
import ResidenceVerification, { type ResidenceInfo } from "./ResidenceVerification";

type Info = ResidenceInfo & { is_admin?: boolean; email: string | null; email_from_social?: boolean; phone_number?: string | null; country?: string; phone_verified_at?: string | null; email_verified_at?: string | null; created_at?: string; login_provider?: string; has_password?: boolean };
type Options = { email_enabled: boolean; phone_enabled: boolean; phone_message: string };

export default function AccountSettings({ info, onUpdate, onLogout }: { info: Info; onUpdate: () => void; onLogout: () => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const socialProvider = info.login_provider === "KAKAO" ? "kakao" : info.login_provider === "NAVER" ? "naver" : null;
  const [options, setOptions] = useState<Options | null>(null);
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [emailError, setEmailError] = useState("");
  const [error, setError] = useState("");
  const [districtChoice, setDistrictChoice] = useState<{ region: string | undefined; district: string } | null>(null);
  const adminDistrict = districtChoice && districtChoice.region === info.region_name ? districtChoice.district : info.region_name?.match(/기흥구|수지구|처인구/)?.[0] || "기흥구";
  const setAdminDistrict = (district: string) => setDistrictChoice({ region: info.region_name, district });
  useEffect(() => { accountRequest<Options>("/account/verification-options").then(setOptions).catch(error => setError(error.message)); }, []);
  const perform = async (action: () => Promise<void>, email = false) => {
    setBusy(true); setError(""); setMessage(""); setEmailMessage(""); setEmailError("");
    try { await action(); } catch (error) { (email ? setEmailError : setError)((error as Error).message); } finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <section className="ui-panel account-form">
      <h2>계정 정보</h2>
      <dl className="account-info-list">
        <div><dt>이메일</dt><dd>{info.email || "이메일 미등록"}<small>{info.email_from_social ? "소셜 계정에서 제공한 이메일" : info.is_admin ? "관리자 인증 면제" : info.email ? info.email_verified_at ? "인증 완료" : "미인증" : socialProvider ? "소셜 계정의 이메일 제공 동의를 확인해 주세요." : "아래에서 이메일을 등록할 수 있습니다."}</small></dd></div>
        <div><dt>가입일</dt><dd>{info.created_at ? new Date(info.created_at).toLocaleDateString("ko-KR") : "확인할 수 없음"}</dd></div>
        <div><dt>로그인 방식</dt><dd>{info.login_provider === "KAKAO" ? "카카오" : info.login_provider === "NAVER" ? "네이버" : "이메일"}</dd></div>
        <div><dt>본인인증</dt><dd>{info.is_admin ? "관리자 인증 면제" : info.phone_verified_at ? "본인인증 완료" : "미인증"}</dd></div>
        <div><dt>전화번호</dt><dd>{info.phone_verified_at && info.phone_number ? info.phone_number.replace(/^(010)(\d{4})(\d{4})$/, "$1-$2-$3") : "본인확인 후 자동 등록"}</dd></div>
        <div><dt>국가</dt><dd>대한민국 (+82)</dd></div>
      </dl>
      {!info.is_admin && <div>
        <p className="ui-description mb-3">전화번호는 휴대폰 본인확인 결과로 자동 등록됩니다. 번호가 변경되었다면 다시 본인확인해 주세요.</p>
        <IdentityVerification disabled={!options?.phone_enabled || (info.login_provider === "LOCAL" && !info.email_verified_at)} onComplete={data => { setMessage(data.message); onUpdate(); }} />
        {info.login_provider === "LOCAL" && !info.email_verified_at && <p className="ui-description">아래에서 가입 이메일을 먼저 인증해 주세요.</p>}
        {options?.phone_enabled && <p className="ui-description">{options.phone_message}</p>}
        {!options?.phone_enabled && <p className="ui-description">휴대폰 본인확인 서비스 준비 중입니다. 소셜 로그인만으로 본인확인 완료 처리하지 않습니다.</p>}
      </div>}
      {socialProvider && !info.email_from_social && <div className="account-separator">
        <p className="ui-description mb-3">활동 인증의 제출자 확인에 소셜 계정 이메일을 사용합니다. 같은 소셜 계정으로 다시 로그인하고 이메일 제공에 동의해 주세요.</p>
        <a className="ui-button ui-button-secondary" href={`${process.env.NEXT_PUBLIC_API_URL}/auth/${socialProvider}/login?email_consent=true`}>소셜 이메일 연결하기</a>
      </div>}
      {!info.is_admin && !info.email_from_social && <div className="account-separator" role="group" aria-label="이메일 인증">
        <h3>이메일 인증</h3>
        {!info.email && <label>등록할 이메일<input type="email" autoComplete="email" maxLength={254} value={email} disabled={busy} onChange={event => { setEmail(event.target.value); setChallenge(""); setCode(""); }} placeholder="name@example.com" /></label>}
        <ActionButton type="button" isDisabled={busy || (!info.email && !email.trim()) || !!info.email_verified_at} className="ui-button ui-button-secondary" onClick={() => void perform(async () => {
          const data = await accountRequest<{ challenge_id: string; message: string }>(info.email ? "/account/email-verification/request" : "/account/email-registration/request", { method: "POST", ...(!info.email ? { body: JSON.stringify({ email }) } : {}), signal: AbortSignal.timeout(30000) });
          setChallenge(data.challenge_id); setEmailMessage(data.message);
        }, true)} variant="secondary" label={info.email_verified_at ? "인증 완료" : "인증번호 받기"} />
        {challenge && <form onSubmit={event => { event.preventDefault(); void perform(async () => {
          const data = await accountRequest<{ message: string }>(info.email ? "/account/email-verification/confirm" : "/account/email-registration/confirm", { method: "POST", body: JSON.stringify({ challenge_id: challenge, code, ...(!info.email ? { email } : {}) }) });
          setChallenge(""); setCode(""); setEmailMessage(data.message); onUpdate();
        }, true); }}><label>인증번호 (5분 이내)<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value)} /></label><ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label="이메일 인증하기" /></form>}
        {emailError && <p role="alert" className="ui-callout ui-callout-danger">{emailError}</p>}
        {emailMessage && <p role="status" className="ui-callout account-success">{emailMessage}</p>}
      </div>}
    </section>
    {info.is_admin ? <section className="ui-panel account-form"><h2>거주 지역 인증</h2><p className="ui-description">관리자는 이메일·본인확인·거주 지역 인증 없이 이용할 수 있습니다.</p>
      <h3>관리자 활동 지역</h3>
      <p className="ui-description">현재 지역: {info.region_name || "미설정"}. 변경 후 작성하는 글은 선택한 지역에 등록됩니다. 기존 글의 지역은 바뀌지 않습니다.</p>
      <form onSubmit={event => { event.preventDefault(); void perform(async () => {
        const data = await accountRequest<{message:string;access_token:string}>("/account/admin-region", {method:"PUT",body:JSON.stringify({district:adminDistrict})});
        localStorage.setItem("token",data.access_token); window.dispatchEvent(new Event("auth-changed"));
        setMessage(data.message); onUpdate();
      }); }}>
        <label>활동 지역<select value={adminDistrict} onChange={event => setAdminDistrict(event.target.value)} disabled={busy}>
          {["기흥구","수지구","처인구"].map(district => <option key={district}>{district}</option>)}
        </select></label>
        <ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label="활동 지역 변경" />
      </form>
    </section> : <ResidenceVerification info={info} onUpdate={onUpdate} />}
    <section className="ui-panel account-form">
      <h2>비밀번호 변경</h2>
      {info.has_password && info.login_provider === "LOCAL" ? <form onSubmit={event => { event.preventDefault(); void perform(async () => {
        if (password !== confirmation) throw new Error("새 비밀번호 확인이 일치하지 않습니다.");
        const data = await accountRequest<{ message: string }>("/account/password", { method: "POST", body: JSON.stringify({ current_password: current, new_password: password }) });
        localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); showToast(data.message, "success"); router.replace("/login");
      }); }}>
        <label>현재 비밀번호<input type="password" autoComplete="current-password" required value={current} onChange={event => setCurrent(event.target.value)} /></label>
        <label>새 비밀번호<input type="password" autoComplete="new-password" minLength={10} maxLength={20} pattern={PASSWORD_PATTERN} title={PASSWORD_HELP} required value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>새 비밀번호 확인<input type="password" autoComplete="new-password" required value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <p className="ui-description">{PASSWORD_HELP}. 변경하면 모든 기기에서 로그아웃됩니다.</p>
        <ActionButton isDisabled={busy} className="ui-button ui-button-primary" type="submit" variant="primary" label="비밀번호 변경" />
        <Link href="/account/recovery" className="account-text-link">비밀번호를 잊으셨나요?</Link>
      </form> : <p className="ui-description">소셜 로그인 계정입니다. 비밀번호 변경·복구는 카카오 또는 네이버에서 진행해 주세요.</p>}
    </section>
    {error && <p role="alert" className="ui-callout ui-callout-danger">{error}</p>}
    {message && <p role="status" className="ui-callout account-success">{message}</p>}
    <ActionButton type="button" className="ui-button ui-button-secondary" onClick={onLogout} variant="secondary" label="로그아웃" />
  </div>;
}
