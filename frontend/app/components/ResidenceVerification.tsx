"use client";
import { useState } from "react";
import { accountRequest } from "../lib/api";
import { POLICY_VERSION } from "../lib/policies";
import PolicyDialog from "./PolicyDialog";
import { currentPosition } from "../lib/location";

export type ResidenceInfo = { region_name?: string; residence_verified_at?: string | null; residence_expires_at?: string | null; residence_valid?: boolean };
export default function ResidenceVerification({ info, onUpdate }: { info: ResidenceInfo; onUpdate: () => void }) {
  const [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(false), [policy, setPolicy] = useState(false);
  const [error, setError] = useState(""), [message, setMessage] = useState("");
  const [measurements, setMeasurements] = useState<{ accuracy: number; region: string; highAccuracy: boolean }[]>([]);
  async function verify() {
    setBusy(true); setError(""); setMessage(""); setMeasurements([]);
    try {
      const position = await currentPosition(async (sample, highAccuracy) => {
        let region: string;
        try {
          const result = await accountRequest<{ region_name: string; supported: boolean }>(`/regions/location?latitude=${sample.coords.latitude}&longitude=${sample.coords.longitude}&diagnostic=true`);
          region = result.region_name + (result.supported ? "" : " (용인시 인증 대상 밖)");
        } catch {
          region = "지역 조회 실패 — 위치 오차는 아래에서 확인할 수 있습니다.";
        }
        setMeasurements(previous => [...previous, { accuracy: sample.coords.accuracy, region, highAccuracy }]);
      });
      const result = await accountRequest<{ message: string }>("/account/residence-verification", { method: "POST", body: JSON.stringify({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy, collected_at: position.timestamp, location_accepted: agreed, policy_version: POLICY_VERSION }) });
      setMessage(result.message); onUpdate();
    } catch (error) {
      const locationError = error as GeolocationPositionError;
      setError(locationError.code === 1 ? "브라우저에서 위치 접근을 허용한 뒤 다시 시도해 주세요." : locationError.code === 2 || locationError.code === 3 ? "현재 위치를 찾지 못했습니다. 기기의 위치 설정을 확인해 주세요." : (error as Error).message);
    } finally { setBusy(false); }
  }
  return <section className="seed-panel account-form">
    <h2>거주 지역 인증</h2>
    <dl className="account-info-list"><div><dt>내 지역</dt><dd>{info.region_name || "확인 필요"}</dd></div>
      <div><dt>인증 상태</dt><dd>{info.residence_valid ? "인증 완료" : info.residence_verified_at ? "인증 만료" : "미인증"}</dd></div>
      {info.residence_expires_at && <div><dt>유효기간</dt><dd>{new Date(/Z$|[+-]\d{2}:\d{2}$/.test(info.residence_expires_at) ? info.residence_expires_at : info.residence_expires_at + "Z").toLocaleString("ko-KR")}</dd></div>}
    </dl>
    <p className="seed-description">현재 위치의 용인시 구로 내 지역을 설정합니다. 인증은 90일간 유효하며, 만료되면 글 작성·활동 참여·포인트 이용 전에 다시 인증해 주세요. 정확한 좌표는 저장하지 않습니다.</p>
    <p className="seed-description">PC에서는 기기와 브라우저의 위치 접근을 모두 허용해야 합니다. 위치를 받지 못하면 같은 장소에서 위치 기능을 켠 휴대폰으로 인증해 주세요.</p>
    <label className="location-consent"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} />현재 위치를 이용한 지역 인증에 동의합니다.</label>
    <button type="button" className="account-text-link" onClick={() => setPolicy(true)}>위치기반서비스 이용약관 자세히</button>
    <button type="button" className="seed-button seed-button-primary" disabled={!agreed || busy} onClick={() => void verify()}>{busy ? "현재 위치 확인 중…" : info.residence_valid ? "현재 위치로 다시 인증" : "현재 위치로 인증"}</button>
    {measurements.length > 0 && <section aria-label="위치 측정 결과" className="seed-callout">
      <h3>위치 측정 결과</h3>
      {measurements.map((sample, index) => <div key={index}>
        <p>{index + 1}차 측정 · {sample.highAccuracy ? "정밀 위치 요청" : "일반 위치 재요청"}</p>
        <dl className="account-info-list"><div><dt>측정 위치</dt><dd>{sample.region}</dd></div>
          <div><dt>예상 오차</dt><dd>{Number.isFinite(sample.accuracy) ? `약 ${Math.ceil(sample.accuracy).toLocaleString("ko-KR")}m` : "확인 불가"}</dd></div></dl>
      </div>)}
      <p className="seed-description">예상 오차는 브라우저가 알려준 위치의 불확실성입니다. 측정 위치가 내 지역과 같아도 오차가 500m를 넘으면 인증하지 않습니다.</p>
    </section>}
    {error && <p role="alert" className="seed-callout seed-callout-danger">{error}</p>}{message && <p role="status" className="seed-callout account-success">{message}</p>}
    {policy && <PolicyDialog id="location" onClose={() => setPolicy(false)} />}
  </section>;
}
