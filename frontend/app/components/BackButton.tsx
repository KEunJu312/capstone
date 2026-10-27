import Link from "next/link";

export default function BackButton({ href = "/mypage", onBack }: { href?: string; onBack?: () => void }) {
  const content = <><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>뒤로</>;
  return onBack ? <button type="button" className="account-back" onClick={onBack}>{content}</button> : <Link href={href} className="account-back">{content}</Link>;
}
