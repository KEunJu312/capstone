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
      const token = localStorage.getItem("token");
      if (!token) { if (active) setMissing([]); return; }
      accountRequest<{ phone_verified_at?: string; residence_valid?: boolean; is_admin?: boolean }>("/users/me").then(info => {
        if (active && localStorage.getItem("token") === token) setMissing(info.is_admin ? [] : [...(!info.phone_verified_at ? ["본인확인을 진행해주세요."] : []), ...(!info.residence_valid ? ["거주 지역 인증을 진행해주세요."] : [])]);
      }).catch(() => {});
    };
    update(); window.addEventListener("focus", update); window.addEventListener("auth-changed", update);
    return () => { active = false; window.removeEventListener("focus", update); window.removeEventListener("auth-changed", update); };
  }, []);
  return missing.length ? <Callout className="verification-notice" title="이웃과 함께하기 전에 인증해 주세요" action={<Link href="/mypage?tab=ACCOUNT" className="seed-button seed-button-secondary">인증하러 가기</Link>}>{missing.join(" ")} 둘러보기는 계속 이용할 수 있습니다.</Callout> : null;
}
