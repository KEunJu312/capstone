"use client";
import ActionButton from "@/app/components/ActionButton";

import Script from "next/script";
import { useState } from "react";
import { accountRequest } from "../lib/api";
import { POLICY_VERSION } from "../lib/policies";
import { completeIdentity, type IdentityPurpose, type IdentityState, type VerificationResult } from "../lib/identity";

type IdentityRequest = { identityVerificationId: string; storeId: string; channelKey: string; redirectUrl: string; test_mode: boolean; ticket?: string };
type IdentityResult = { identityVerificationId?: string; code?: string; message?: string };
declare global {
  interface Window { PortOne?: { requestIdentityVerification: (request: Omit<IdentityRequest, "test_mode" | "ticket"> & { forceRedirect: boolean; bypass: { inicisUnified: { flgFixedUser: "N"; FRGNDInfo: "N" } } }) => Promise<IdentityResult | undefined> } }
}

export default function IdentityVerification({ disabled, onComplete, purpose = "LINK", signupCredential, onStart }: { disabled: boolean; onComplete: (result: VerificationResult) => void; purpose?: IdentityPurpose; signupCredential?: { email_ticket?: string; social_ticket?: string }; onStart?: () => void }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start() {
    setBusy(true); setError("");
    try {
      if (!window.PortOne) throw new Error("본인확인 화면을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.");
      const { ticket, identityVerificationId, storeId, channelKey, redirectUrl } = await accountRequest<IdentityRequest>(purpose === "SIGNUP" ? "/auth/signup/identity/request" : purpose === "LINK" ? "/account/phone-verification" : "/account/recovery/phone/request", { method: "POST", ...(purpose === "SIGNUP" ? { credentials: "include", body: JSON.stringify({ ...signupCredential, terms_accepted: true, privacy_accepted: true, policy_version: POLICY_VERSION }) } : purpose !== "LINK" ? { body: JSON.stringify({ purpose }) } : {}) });
      const request = { identityVerificationId, storeId, channelKey, redirectUrl };
      if (new URL(request.redirectUrl).origin !== window.location.origin) throw new Error("현재 접속 주소와 본인확인 복귀 주소가 다릅니다. 관리자에게 FRONTEND_URL 설정을 확인해 주세요.");
      const state: IdentityState = { id: request.identityVerificationId, purpose, ticket };
      if (purpose === "RESET_PASSWORD") sessionStorage.removeItem("phone-reset-ticket");
      sessionStorage.setItem("portone-identity", JSON.stringify(state));
      onStart?.();
      const result = await window.PortOne.requestIdentityVerification({ ...request, forceRedirect: true, bypass: { inicisUnified: { flgFixedUser: "N", FRGNDInfo: "N" } } });
      if (!result) return;
      if (result.code !== undefined) throw new Error(result.message || "본인확인이 취소되었거나 실패했습니다.");
      if (result.identityVerificationId !== request.identityVerificationId) throw new Error("본인확인 요청이 일치하지 않습니다.");
      const data = await completeIdentity(state);
      sessionStorage.removeItem("portone-identity"); onComplete(data);
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  return <>
    {!disabled && <Script src="https://cdn.portone.io/v2/browser-sdk.js" onReady={() => setReady(true)} onError={() => setError("본인확인 화면을 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.")} />}
    <ActionButton type="button" isDisabled={disabled || busy || !ready} className="ui-button ui-button-secondary" onClick={() => void start()} variant="secondary" label={busy ? "본인확인 진행 중…" : "휴대폰 본인확인"} />
    {error && <p role="alert" className="ui-callout ui-callout-danger">{error}</p>}
  </>;
}
