import Link from "next/link";
import SupportFrame from "../../../components/SupportFrame";

export default function PointShopGuide() {
  return <SupportFrame title="[필독] 포인트 상점 이용 안내" backHref="/support/notices"><article className="ui-panel support-article community-guide">
    <h2 id="points">모여용 포인트란?</h2><p>주민의 참여와 실천으로 얻은 가치를 지역 안에서 다시 사용하는 지역 화폐로 가정한 서비스 포인트입니다. 지역 참여 인증과 데일리 미션 등에서 승인된 보상을 모아 포인트 상점에서 상품으로 교환합니다.</p>
    <p>현재 용인와이페이·경기지역화폐 등 실제 지역화폐 결제망과 연동된 것은 아닙니다. 현금 환전·송금·외부 가맹점 결제를 보장하지 않습니다. 마스코트 성장에 쓰이는 에너지와 상점 포인트는 구분됩니다.</p>
    <h2>상품 교환 순서</h2><ol><li>로그인 후 포인트 상점에서 상품 설명과 필요한 포인트를 확인합니다.</li><li>보유 포인트가 충분한지 확인하고 상품을 교환합니다.</li><li>상품 가격만큼 포인트가 차감됩니다. 교환한 쿠폰은 마이페이지 → 내 쿠폰함에서 확인합니다.</li></ol>
    <h2 id="coupon">쿠폰 확인과 이용</h2><p>내 쿠폰함에서 상품과 남은 금액을 확인합니다. 쿠폰 사용 처리는 권한이 있는 운영자가 진행합니다. 실제 이용 가능한 장소와 조건은 상품 설명과 운영자의 안내를 확인해 주세요. 쿠폰 바코드는 다른 사람에게 공유하지 마세요.</p>
    <h2>교환이 되지 않거나 내역이 다를 때</h2><p>포인트가 부족하거나 판매가 중지된 상품은 교환할 수 없습니다. 교환 후에는 먼저 내 쿠폰함과 포인트 사용 내역을 확인합니다. 쿠폰이 보이지 않는다고 반복해서 교환하지 말고 고객센터로 문의해 주세요.</p>
    <p>취소·환불이나 사용 내역 확인이 필요한 경우 고객센터를 이용합니다. 챗봇은 개인 잔액을 조회하거나 결제·환불을 실행하지 않습니다.</p>
    <Link href="/shop" className="account-text-link">포인트 상점으로 이동 →</Link>
  </article></SupportFrame>;
}
