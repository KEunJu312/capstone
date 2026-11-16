import Link from "next/link";
import SupportFrame from "../../../components/SupportFrame";

export default function DailyMissionGuide() {
  return <SupportFrame title="[필독] 데일리 미션 이용 안내" backHref="/support/notices"><article className="ui-panel support-article community-guide">
    <p>데일리 미션은 동네를 위한 작은 실천을 하루 단위로 참여하는 활동입니다. 오늘의 미션에서 활동 내용과 보상 포인트를 확인합니다.</p>
    <h2>참여 순서</h2><ol><li>로그인 후 데일리 미션에서 오늘의 활동을 확인합니다.</li><li>미션에 안내된 활동을 직접 수행하고 인증 사진을 준비합니다.</li><li>해당 미션 당일에 인증 사진을 제출합니다. 한국 시간을 기준으로 합니다.</li><li>관리자가 사진을 심사합니다. 승인되면 미션에 표시된 포인트가 한 번 지급됩니다.</li></ol>
    <h2 id="review">심사와 다시 제출</h2><p>대기 중이거나 이미 승인된 인증은 중복 제출할 수 없습니다. 반려된 경우 사유를 확인하고, 같은 미션이 오늘 진행 중일 때 사진을 보완해 다시 제출합니다. 종료된 미션에는 새로 제출할 수 없습니다.</p>
    <p>지역 참여의 주최자·참여자 보고서에 적용되는 7일 기한은 데일리 미션에 적용되지 않습니다. 보상과 참여 조건은 해당 미션 화면의 안내를 먼저 확인해 주세요.</p>
    <h2>사진을 올릴 때</h2><p>JPG·PNG·WEBP 사진을 5MB 이하로 첨부합니다. 활동을 확인할 수 있는 사진을 사용하고, 다른 사람의 얼굴이나 개인정보가 불필요하게 포함되지 않도록 주의해 주세요.</p>
    <h2>오늘의 미션이 보이지 않나요?</h2><p>오늘 활성화된 미션이 없으면 표시되지 않을 수 있습니다. 반복되는 오류나 심사 문의는 고객센터에 남겨 주세요. 미션 제출만으로 즉시 포인트가 지급되지는 않습니다.</p>
    <Link href="/missions" className="account-text-link">데일리 미션으로 이동 →</Link>
  </article></SupportFrame>;
}
