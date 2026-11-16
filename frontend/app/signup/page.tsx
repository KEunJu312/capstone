"use client";
import ActionButton from "@/app/components/ActionButton";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "../components/ToastContext";
import { accountRequest } from "../lib/api";
import { PASSWORD_HELP, PASSWORD_PATTERN } from "../lib/password";
import { POLICY_VERSION } from "../lib/policies";
import { resetBrowseRegion } from "../lib/region";
import SignupConsent from "../components/SignupConsent";
import IdentityVerification from "../components/IdentityVerification";

type Region = { id: number; name: string };
export default function SignupPage() {
  const router = useRouter();
  const { confirmAction } = useToast();
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [confirmation, setConfirmation] = useState("");
  const [nickname, setNickname] = useState(""), [region, setRegion] = useState("");
  const [regions, setRegions] = useState<Region[]>([]), [social, setSocial] = useState<{ provider: string; ticket: string } | null>(null);
  const [terms, setTerms] = useState(false), [privacy, setPrivacy] = useState(false);
  const [challenge, setChallenge] = useState(""), [code, setCode] = useState(""), [emailTicket, setEmailTicket] = useState("");
  const [identityTicket, setIdentityTicket] = useState("");
  const [signupAvailable, setSignupAvailable] = useState(false);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const [error, setError] = useState(""), [message, setMessage] = useState("");
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    let ticket = new URLSearchParams(window.location.search).get("ticket");
    const existing = new URLSearchParams(window.location.hash.slice(1)).get("existing");
    if (!ticket && !existing) {
      try {
        const draft = JSON.parse(sessionStorage.getItem("signup-draft") || "null");
        const identity = JSON.parse(sessionStorage.getItem("signup-identity-result") || "null");
        if (draft && draft.expiresAt > Date.now()) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore the expiring browser draft after an external identity redirect.
          setEmail(draft.email || ""); setEmailTicket(draft.emailTicket || ""); setNickname(draft.nickname || "");
          setRegion(draft.region || ""); setTerms(draft.terms === true); setPrivacy(draft.privacy === true);
          ticket = draft.social?.ticket || null;
          if (identity?.expiresAt > Date.now()) setIdentityTicket(identity.ticket);
        }
      } catch { sessionStorage.removeItem("signup-draft"); sessionStorage.removeItem("signup-identity-result"); }
    } else { sessionStorage.removeItem("signup-draft"); sessionStorage.removeItem("signup-identity-result"); }
    window.history.replaceState(null, "", "/signup");
    Promise.all([
      accountRequest<{ signup_enabled: boolean }>("/account/verification-options").then(data => setSignupAvailable(data.signup_enabled === true)),
      accountRequest<Region[]>("/regions").then(rows => setRegions(rows.filter(row => /^경기도 용인시 (기흥구|수지구|처인구)$/.test(row.name)))),
      ticket ? accountRequest<{ provider: string; nickname: string }>("/auth/social/info", { method: "POST", credentials: "include", body: JSON.stringify({ ticket }) }).then(data => { setSocial({ provider: data.provider, ticket }); setNickname(data.nickname); }) : Promise.resolve(),
      existing ? accountRequest<{ provider: string; nickname: string; region: string | null }>("/auth/social/existing", { method: "POST", credentials: "include", body: JSON.stringify({ ticket: existing }) }).then(async data => {
        const provider = data.provider === "KAKAO" ? "카카오" : "네이버";
        const summary = `${provider} · ${data.nickname}${data.region ? ` · ${data.region}` : ""}`;
        if (!(await confirmAction(`${summary}\n이미 가입된 계정이 있습니다. 해당 계정으로 로그인할까요?`, { title: "이미 가입된 계정", confirmLabel: "이 계정으로 로그인" }))) {
          setMessage("로그인을 취소했습니다. 가입된 계정으로 로그인하거나 계정 찾기를 이용해 주세요.");
          return;
        }
        const session = await accountRequest<{ access_token: string }>("/auth/social/exchange", { method: "POST", credentials: "include", body: JSON.stringify({ code: existing }) });
        localStorage.setItem("token", session.access_token); resetBrowseRegion(); window.dispatchEvent(new Event("auth-changed"));
        router.replace("/");
      }) : Promise.resolve(),
    ]).catch(error => setError(error.message)).finally(() => setLoading(false));
  }, [confirmAction, router]);
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  async function sendCode() {
    if (!privacy || !terms) throw new Error("서비스 이용약관과 개인정보 수집·이용에 먼저 동의해 주세요.");
    const data = await accountRequest<{ challenge_id: string; message: string }>("/auth/signup/email/request", { method: "POST", body: JSON.stringify({ email }), signal: AbortSignal.timeout(30000) });
    setChallenge(data.challenge_id); setMessage(data.message);
  }
  async function signup() {
    if (!identityTicket) throw new Error("가입 전 휴대폰 본인확인을 완료해 주세요.");
    if (!social && !emailTicket) throw new Error("가입 이메일을 먼저 확인해 주세요.");
    if (!social && password !== confirmation) throw new Error("비밀번호 확인이 일치하지 않습니다.");
    const common = { nickname: nickname.trim(), region_id: Number(region), terms_accepted: terms, privacy_accepted: privacy, policy_version: POLICY_VERSION, identity_ticket: identityTicket };
    const data = await accountRequest<{ access_token?: string }>(social ? "/auth/social/signup" : "/auth/signup", { method: "POST", ...(social ? { credentials: "include" as const } : {}), body: JSON.stringify(social ? { ...common, ticket: social.ticket } : { ...common, email, password, email_ticket: emailTicket }) });
    if (data.access_token) { localStorage.setItem("token", data.access_token); resetBrowseRegion(); window.dispatchEvent(new Event("auth-changed")); }
    setDone(true);
    sessionStorage.removeItem("signup-draft"); sessionStorage.removeItem("signup-identity-result");
  }
  return <main className="auth-page"><section className="ui-panel auth-card account-form">
    <Link href="/" className="auth-brand"><Image  width={144} height={144} src="/MoyeoYong.png" alt="모여용 홈" /></Link>
    <header><p className="auth-eyebrow">우리 동네를 더 가깝게</p><h1>{done ? "가입을 완료했습니다" : "회원가입"}</h1><p className="ui-description">{done ? "게시물 작성과 지역 활동을 시작하기 전에 계정 정보에서 거주 지역 인증을 완료해 주세요." : social ? `${social.provider === "KAKAO" ? "카카오" : "네이버"} 계정으로 모여용을 시작하세요.` : "사용할 이메일을 확인하고 내 동네를 선택해 주세요."}</p></header>
    {loading ? <p role="status">가입 정보를 확인하고 있습니다.</p> : done ? <Link href={social ? "/mypage?tab=ACCOUNT" : "/login"} className="ui-button ui-button-primary">{social ? "계정 인증하러 가기" : "로그인하기"}</Link> : <>
      <SignupConsent terms={terms} privacy={privacy} onTerms={setTerms} onPrivacy={setPrivacy} />
      {!social && <section className="auth-email-verification" aria-label="이메일 확인">
        <label>가입 이메일<input type="email" autoComplete="email" maxLength={254} value={email} onChange={event => { setEmail(event.target.value); setEmailTicket(""); setIdentityTicket(""); sessionStorage.removeItem("signup-draft"); sessionStorage.removeItem("signup-identity-result"); setChallenge(""); setCode(""); setMessage(""); }} /></label>
        <button type="button" disabled={busy || !!emailTicket || !email.trim()} className="ui-button ui-button-secondary" onClick={() => void perform(sendCode)}>{emailTicket ? "이메일 확인 완료" : challenge ? "인증번호 다시 받기" : "인증번호 받기"}</button>
        {challenge && !emailTicket && <form onSubmit={event => { event.preventDefault(); void perform(async () => {
          const data = await accountRequest<{ email_ticket: string; message: string }>("/auth/signup/email/confirm", { method: "POST", body: JSON.stringify({ challenge_id: challenge, code }) });
          setEmailTicket(data.email_ticket); setCode(""); setMessage(data.message);
        }); }}><label>이메일 인증번호<input required pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" inputMode="numeric" value={code} onChange={event => setCode(event.target.value)} /></label><ActionButton isDisabled={busy} className="ui-button ui-button-secondary" type="submit" variant="secondary" label="이메일 확인" /></form>}
        {message && <p role="status" className="ui-callout account-success">{message}</p>}
      </section>}
      <section className="auth-email-verification" aria-label="가입 본인확인">
        <h2>휴대폰 본인확인</h2>
        <p className="ui-description">한 사람은 계정 하나만 사용할 수 있습니다. 탈퇴 후 30일이 지나야 다시 가입할 수 있습니다.</p>
        {!signupAvailable && <p role="status">본인확인 서비스 준비 중으로 현재 신규 가입을 완료할 수 없습니다.</p>}
        {identityTicket ? <p role="status">본인확인 완료</p> : <IdentityVerification purpose="SIGNUP" disabled={!signupAvailable || busy || !terms || !privacy || (!social && !emailTicket)} signupCredential={social ? { social_ticket: social.ticket } : { email_ticket: emailTicket }} onStart={() => {
          sessionStorage.setItem("signup-draft", JSON.stringify({ email, emailTicket, nickname, region, terms, privacy, social, expiresAt: Date.now() + 600000 }));
          sessionStorage.removeItem("signup-identity-result");
        }} onComplete={data => {
          if (!data.verified || !data.signup_identity_ticket) { setError("본인확인을 완료해야 가입할 수 있습니다."); return; }
          setIdentityTicket(data.signup_identity_ticket);
          sessionStorage.setItem("signup-identity-result", JSON.stringify({ ticket: data.signup_identity_ticket, expiresAt: Date.now() + 600000 }));
        }} />}
      </section>
      <form onSubmit={event => { event.preventDefault(); void perform(signup); }}>
        {!social && <><label>비밀번호<input required type="password" autoComplete="new-password" minLength={10} maxLength={20} pattern={PASSWORD_PATTERN} title={PASSWORD_HELP} value={password} onChange={event => setPassword(event.target.value)} /></label><p className="ui-description">{PASSWORD_HELP}</p><label>비밀번호 확인<input required type="password" autoComplete="new-password" minLength={10} maxLength={20} value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label></>}
        <label>닉네임<input required minLength={2} maxLength={15} autoComplete="nickname" placeholder="이웃에게 보여줄 이름" value={nickname} onChange={event => setNickname(event.target.value)} /></label>
        <label>내 동네<select aria-label="내 동네" required value={region} onChange={event => setRegion(event.target.value)}><option value="" disabled>용인시의 구를 선택해 주세요</option>{regions.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <p className="ui-description">선택한 지역은 기본 조회 지역입니다. 거주 지역 인증은 가입 후 현재 위치로 진행합니다.</p>
        <ActionButton isDisabled={!signupAvailable || busy || !terms || !privacy || !identityTicket || (!social && !emailTicket)} className="ui-button ui-button-primary w-full" type="submit" variant="primary" label={busy ? "처리 중…" : "가입 완료"} />
      </form>
      <p className="auth-footer">이미 가입하셨나요? <Link href="/login">로그인</Link></p>
      {!social && <div className="auth-social-links"><a className="auth-naver" href={`${process.env.NEXT_PUBLIC_API_URL}/auth/naver/login?intent=signup`}>네이버로 시작하기</a><a className="auth-kakao" href={`${process.env.NEXT_PUBLIC_API_URL}/auth/kakao/login?intent=signup`}>카카오로 시작하기</a></div>}
    </>}
    {error && <p role="alert" className="ui-callout ui-callout-danger">{error}</p>}{social && message && <p role="status" className="ui-callout account-success">{message}</p>}
  </section></main>;
}
