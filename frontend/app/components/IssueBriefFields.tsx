"use client";

export type IssueBriefValues = { location: string; observed_on: string; affected: string; desired_change: string };
export const emptyIssueBrief: IssueBriefValues = { location: "", observed_on: "", affected: "", desired_change: "" };
export function todayInKorea() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
}

export default function IssueBriefFields({ value, onChange, disabled = false }: {
  value: IssueBriefValues; onChange: (value: IssueBriefValues) => void; disabled?: boolean;
}) {
  return <fieldset disabled={disabled} className="issue-brief-fields">
    <legend className="sr-only">생활 의견 문제 정보</legend>
    <div className="issue-field-grid">
      <label>발생 장소<input required maxLength={200} value={value.location} onChange={e => onChange({ ...value, location: e.target.value })} placeholder="예: 기흥구 ○○공원 입구" /></label>
      <label>발생·확인 날짜<input type="date" required max={todayInKorea()} value={value.observed_on}
        onInvalid={e => { if (e.currentTarget.validity.rangeOverflow) e.currentTarget.setCustomValidity("발생·확인 날짜를 확인해 주세요. 오늘 이후 날짜는 선택할 수 없습니다."); }}
        onInput={e => e.currentTarget.setCustomValidity("")}
        onChange={e => onChange({ ...value, observed_on: e.target.value })} /></label>
    </div>
    <label>영향받는 대상 (선택)<textarea rows={2} maxLength={1000} value={value.affected} onChange={e => onChange({ ...value, affected: e.target.value })} placeholder="예: 공원을 산책하는 주민" /></label>
    <label>원하는 변화 (선택)<textarea rows={2} maxLength={2000} value={value.desired_change} onChange={e => onChange({ ...value, desired_change: e.target.value })} placeholder="아직 해결 방법을 몰라도 괜찮아요." /></label>
  </fieldset>;
}
