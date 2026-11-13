import Link from "next/link";

export default function SiteFooter() {
  return <footer className="site-footer" aria-label="모여용 서비스 정보">
    <div className="site-footer-inner">
      <strong className="site-footer-name">모여용</strong>
      <p>용인시 이웃이 이야기를 나누고, 동네 문제를 함께 해결하는 주민 참여 서비스</p>
      <p>호스팅 · Amazon Web Services (AWS)</p>
      <nav aria-label="서비스 안내">
        <Link href="/support/policies?policy=terms">이용약관</Link>
        <Link href="/support/policies?policy=privacy"><strong>개인정보처리방침</strong></Link>
        <Link href="/support/policies?policy=operation">운영 정책</Link>
        <Link href="/support/policies?policy=location">위치기반서비스 이용약관</Link>
        <Link href="/support/notices">공지사항</Link>
        <Link href="/support/contact">문의하기</Link>
      </nav>
    </div>
  </footer>;
}
