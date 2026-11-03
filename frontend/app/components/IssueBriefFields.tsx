"use client";

export type IssueBriefValues = { location: string; observed_on: string; affected: string; desired_change: string; success_criterion?: string };
export const emptyIssueBrief: IssueBriefValues = { location: "", observed_on: "", affected: "", desired_change: "", success_criterion: "" };
export function todayInKorea() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
}

export default function IssueBriefFields({ value, onChange, disabled = false }: {
  value: IssueBriefValues; onChange: (value: IssueBriefValues) => void; disabled?: boolean;
}) {
  return <fieldset disabled={disabled} className="issue-brief-fields">
    <legend>어디에서, 언제 겪은 일인가요?</legend>
    <p className="seed-description">장소와 날짜만 먼저 알려 주세요. 해결 방법은 이웃과 함께 찾아도 괜찮아요.</p>
    <div className="issue-field-grid">
      <label>발생 장소<input required maxLength={200} value={value.location} onChange={e => onChange({ ...value, location: e.target.value })} placeholder="예: 기흥구 ○○공원 입구" /></label>
      <label>발생·확인 날짜<input type="date" required max={todayInKorea()} value={value.observed_on}
        onInvalid={e => { if (e.currentTarget.validity.rangeOverflow) e.currentTarget.setCustomValidity("발생·확인 날짜를 확인해 주세요. 오늘 이후 날짜는 선택할 수 없습니다."); }}
        onInput={e => e.currentTarget.setCustomValidity("")}
        onChange={e => onChange({ ...value, observed_on: e.target.value })} /></label>
    </div>
    <details className="issue-optional" open={Boolean(value.affected || value.desired_change) || undefined}>
      <summary>건의할 내용을 더 적고 싶어요 <span className="seed-chip">선택</span></summary>
      <p>원하는 변화가 있다면 적어 주세요. 등록 후 이웃의 의견과 근거를 모아 용인시 건의 초안으로 다듬을 수 있어요.</p>
      <label>영향받는 대상 (선택)<textarea rows={2} maxLength={1000} value={value.affected} onChange={e => onChange({ ...value, affected: e.target.value })} placeholder="예: 공원을 산책하는 주민" /></label>
      <label>원하는 변화 (선택)<textarea rows={3} maxLength={2000} value={value.desired_change} onChange={e => onChange({ ...value, desired_change: e.target.value })} placeholder="예: 쓰레기가 반복해서 쌓이지 않도록 수거 주기를 검토해 주세요." /></label>
      <label>어떻게 달라지면 해결된 걸까요? (선택)<textarea rows={2} maxLength={1000} value={value.success_criterion || ""} onChange={e => onChange({ ...value, success_criterion: e.target.value })} placeholder="예: 정리 후 일주일 동안 같은 장소에 쓰레기가 다시 쌓이지 않는지 확인" /></label>
    </details>
  </fieldset>;
}
