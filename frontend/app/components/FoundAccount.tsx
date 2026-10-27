import Link from "next/link";
import type { FoundAccount as Account } from "../lib/identity";
export default function FoundAccount({ account }: { account: Account }) {
  return <div className="seed-callout account-success"><strong>{account.email || "이메일이 연결되지 않은 소셜 계정"}</strong><p>{account.provider === "LOCAL" ? "이메일로 가입한 계정입니다." : `${account.provider === "KAKAO" ? "카카오" : "네이버"}로 가입한 계정입니다. 해당 로그인 버튼을 이용해 주세요.`}</p><Link href="/login" className="account-text-link">로그인하기</Link></div>;
}
