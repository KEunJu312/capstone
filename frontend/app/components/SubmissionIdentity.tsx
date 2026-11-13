"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";

export default function SubmissionIdentity() {
  const [user, setUser] = useState<{ nickname: string; email: string | null } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    accountRequest<{ nickname: string; email: string | null }>("/users/me")
      .then(value => { if (active) setUser(value); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <div className="submission-identity"><strong>제출자 정보</strong>{user ? <><span>{user.nickname || "동네 이웃"}</span><span>{user.email || "이메일 미등록"}</span>{!user.email && <Link href="/mypage?tab=ACCOUNT">이메일 등록하기</Link>}</> : <span role="status">{failed ? "제출자 정보를 불러오지 못했습니다. 계정 정보를 확인해 주세요." : "제출자 정보를 확인하고 있습니다."}</span>}</div>;
}
