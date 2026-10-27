import Link from "next/link";
import SupportFrame from "../components/SupportFrame";

export default function SupportPage() {
  return <SupportFrame title="고객지원" backHref="/mypage"><section className="seed-panel account-form">
    {[
      ["/support/notices", "공지사항", "서비스 변경과 운영 소식을 확인해 주세요."],
      ["/support/contact", "고객센터", "불편한 점을 접수하고 관리자 답변을 확인해 주세요."],
      ["/support/policies", "약관 및 정책", "서비스·개인정보·운영·위치정보 정책을 확인해 주세요."],
      ["/mypage?tab=WITHDRAW", "회원 탈퇴", "탈퇴 시 삭제되는 정보를 확인해 주세요."],
    ].map(([href, title, description]) => <Link key={href} href={href} className="support-menu-row"><div><strong>{title}</strong><p>{description}</p></div><span aria-hidden="true">›</span></Link>)}
  </section></SupportFrame>;
}
