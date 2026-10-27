"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import Callout from "./Callout";

export default function VerificationNotice() {
  const [missing, setMissing] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    const update = () => {
      if (!localStorage.getItem("token")) return;
      accountRequest<{ login_provider: string; email_verified_at?: string; phone_verified_at?: string; residence_valid?: boolean }>("/users/me").then(info => {
        if (active) setMissing([...(info.login_provider === "LOCAL" && !info.email_verified_at ? ["이메일 확인"] : []), ...(!info.phone_verified_at ? ["휴대폰 본인확인"] : []), ...(!info.residence_valid ? ["거주 지역 인증"] : [])]);
      }).catch(() => {});
    };
    update(); window.addEventListener("focus", update); window.addEventListener("auth-changed", update);
    return () => { active = false; window.removeEventListener("focus", update); window.removeEventListener("auth-changed", update); };
  }, []);
  return missing.length ? <Callout className="verification-notice" title="이웃과 함께하기 전에 인증해 주세요" action={<Link href="/mypage?tab=ACCOUNT" className="seed-button seed-button-secondary">인증하러 가기</Link>}>{missing.join(" · ")}이 필요합니다. 둘러보기는 계속 이용할 수 있습니다.</Callout> : null;
}
