"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import type { ActivityPlace } from "../lib/activity";

import type { KakaoMap, KakaoMarker, PlaceResult } from "../lib/kakao-map";

export default function ActivityPlacePicker({ value, onChange }: { value: ActivityPlace; onChange: (value: ActivityPlace) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<KakaoMap | null>(null);
  const marker = useRef<KakaoMarker | null>(null);
  const latest = useRef({ value, onChange });
  useEffect(() => { latest.current = { value, onChange }; }, [value, onChange]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchId = useRef(0);

  const initMap = useCallback(() => {
    const kakao = window.kakao;
    if (!kakao?.maps || map.current) return;
    kakao.maps.load(() => {
      if (!container.current || map.current) return;
      const place = latest.current.value;
      const center = new kakao.maps.LatLng(place.latitude ?? 37.2411, place.longitude ?? 127.1776);
      map.current = new kakao.maps.Map(container.current, { center, level: 4 });
      marker.current = new kakao.maps.Marker({ position: center, ...(place.latitude !== null && place.longitude !== null ? { map: map.current } : {}) });
      kakao.maps.event.addListener(map.current, "click", (event) => {
        searchId.current++;
        setResults([]);
        const latitude = event.latLng.getLat(), longitude = event.latLng.getLng();
        latest.current.onChange({ location_address: "", latitude, longitude });
        new kakao.maps.services.Geocoder().coord2Address(longitude, latitude, (addresses, status) => {
          const current = latest.current.value;
          if (status !== kakao.maps.services.Status.OK || !addresses.length || current.latitude !== latitude || current.longitude !== longitude || current.location_address) return;
          latest.current.onChange({ ...current, location_address: addresses[0].road_address?.address_name || addresses[0].address?.address_name || "" });
        });
      });
      setReady(true);
    });
  }, []);

  useEffect(() => {
    const sequence = searchId;
    initMap();
    const timeout = setTimeout(() => {
      if (!map.current) setError("지도를 사용할 수 없습니다. 주소·좌표를 직접 입력해 주세요.");
    }, 8000);
    return () => { clearTimeout(timeout); sequence.current++; };
  }, [initMap]);
  useEffect(() => {
    if (!ready || !map.current || !marker.current || !window.kakao) return;
    if (value.latitude === null || value.longitude === null) { marker.current.setMap(null); return; }
    const point = new window.kakao.maps.LatLng(value.latitude, value.longitude);
    marker.current.setPosition(point);
    marker.current.setMap(map.current);
    map.current.setCenter(point);
  }, [ready, value.latitude, value.longitude]);

  const search = () => {
    const kakao = window.kakao;
    if (!ready || !query.trim() || !kakao) return;
    const id = ++searchId.current;
    setError(""); setResults([]); setSearching(true);
    const timeout = setTimeout(() => {
      if (id !== searchId.current) return;
      searchId.current++; setSearching(false); setError("장소 검색이 지연됩니다. 주소·좌표를 직접 지정해 주세요.");
    }, 8000);
    new kakao.maps.services.Places().keywordSearch(query.trim(), (data: PlaceResult[], status: string) => {
      if (id !== searchId.current) { clearTimeout(timeout); return; }
      if (status === kakao.maps.services.Status.OK) {
        clearTimeout(timeout); setSearching(false); setResults(data.slice(0, 5));
      } else {
        new kakao.maps.services.Geocoder().addressSearch(query.trim(), (addresses, addressStatus) => {
          clearTimeout(timeout);
          if (id !== searchId.current) return;
          setSearching(false);
          if (addressStatus === kakao.maps.services.Status.OK) {
            setResults(addresses.slice(0, 5).map((address, index) => ({ ...address, id: String(index), place_name: address.address_name })));
          } else setError("검색 결과가 없습니다. 지도에서 위치를 선택하거나 주소·좌표를 직접 지정해 주세요.");
        });
      }
    });
  };

  return <fieldset className="activity-place-picker">
    <legend>만나는 위치 지정</legend>
    {process.env.NEXT_PUBLIC_KAKAO_MAP_KEY && <Script id="kakao-maps-sdk"
      src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_MAP_KEY}&libraries=services&autoload=false`}
      onReady={initMap} onError={() => setError("지도를 불러오지 못했습니다. 주소·좌표를 직접 입력해 주세요.")} />}
    <div className="flex gap-2">
      <input className="site-search-input" aria-label="장소·주소 검색" value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); search(); } }} placeholder="장소·주소" />
      <button type="button" className="nav-auth" disabled={!ready || searching} onClick={search}>{searching ? "검색 중" : "장소 검색"}</button>
    </div>
    {results.length > 0 && <ul className="place-results">{results.map(result => <li key={result.id}>
      <button type="button" onClick={() => {
        onChange({ location_address: result.road_address_name || result.address_name, latitude: Number(result.y), longitude: Number(result.x) });
        setResults([]); setError("");
      }}><strong>{result.place_name}</strong><span>{result.road_address_name || result.address_name}</span></button>
    </li>)}</ul>}
    <div ref={container} className="place-map" aria-label="지도를 눌러 만나는 위치 선택" />
    <p className="text-xs text-gray-500">검색 결과를 선택하거나 지도를 눌러 정확한 만남 지점을 지정해 주세요. 좌표가 없으면 주소로 안내합니다.</p>
    <label>상세 주소<input maxLength={300} value={value.location_address} placeholder="도로명 주소와 만나는 장소 (예: 정문 앞)"
      onChange={event => onChange({ ...value, location_address: event.target.value })} /></label>
    <details><summary>좌표 직접 입력{value.latitude !== null && value.longitude !== null ? " · 위치 지정됨" : " (선택)"}</summary>
      <div className="grid grid-cols-2 gap-3 mt-3">{(["latitude", "longitude"] as const).map(key => <label key={key}>
        {key === "latitude" ? "위도" : "경도"}<input type="number" step="any" min={key === "latitude" ? -90 : -180} max={key === "latitude" ? 90 : 180}
          value={value[key] ?? ""} onChange={event => onChange({ ...value, [key]: event.target.value === "" ? null : Number(event.target.value) })} />
      </label>)}</div>
    </details>
    {(error || !process.env.NEXT_PUBLIC_KAKAO_MAP_KEY) && <p role="status" className="text-xs text-gray-600">{error || "지도 설정이 없어 주소·좌표 입력으로 위치를 지정할 수 있습니다."}</p>}
  </fieldset>;
}
