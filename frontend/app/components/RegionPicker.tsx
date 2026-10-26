"use client";

import { useRef, useState } from "react";

export default function RegionPicker({ currentName, onSelect }: {
  currentName: string;
  onSelect: (area: { district: string }) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [district, setDistrict] = useState("기흥구");
  const [error, setError] = useState("");
  const [locating, setLocating] = useState(false);

  const locate = () => {
    setError("");
    if (!navigator.geolocation) return setError("현재 위치를 지원하지 않는 브라우저입니다. 지역을 직접 선택해 주세요.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const query = new URLSearchParams({ latitude: String(coords.latitude), longitude: String(coords.longitude) });
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions/location?${query}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "현재 위치를 확인하지 못했습니다.");
        onSelect({ district: data.district });
      } catch (error) {
        setError(error instanceof Error ? error.message : "지역을 직접 선택해 주세요.");
      } finally { setLocating(false); }
    }, () => {
      setLocating(false);
      setError("위치 권한이나 수신 상태를 확인하거나 지역을 직접 선택해 주세요.");
    }, { timeout: 10000, maximumAge: 60000 });
  };

  return (
    <div className="region-picker">
      <button type="button" className="nav-auth" onClick={() => {
        const match = currentName.match(/기흥구|수지구|처인구/);
        setDistrict(match?.[0] || "기흥구");
        dialog.current?.showModal();
      }}>지역 선택</button>
      <button type="button" className="nav-auth" disabled={locating} onClick={locate}>
        {locating ? "위치 확인 중…" : "현재 위치로 설정"}
      </button>
      {error && <p className="region-error" role="alert">{error}</p>}
      <dialog ref={dialog} className="region-dialog">
        <form onSubmit={event => {
          event.preventDefault();
          setError("");
          onSelect({ district });
          dialog.current?.close();
        }}>
          <header><h2>조회 지역 선택</h2><button type="button" aria-label="지역 선택 닫기" onClick={() => dialog.current?.close()}>×</button></header>
          <p>경기도 용인시 내에서 조회할 지역을 선택해 주세요.</p>
          <div className="region-fixed"><span>경기도</span><span>용인시</span></div>
          <div className="region-field"><label htmlFor="region-district">구</label><select id="region-district" value={district} onChange={event => setDistrict(event.target.value)}>
            {["기흥구", "수지구", "처인구"].map(name => <option key={name}>{name}</option>)}
          </select></div>
          <p>조회 지역만 변경됩니다. 게시물은 가입 지역에 등록됩니다.</p>
          <button type="submit" className="home-button">이 지역으로 보기</button>
        </form>
      </dialog>
    </div>
  );
}
