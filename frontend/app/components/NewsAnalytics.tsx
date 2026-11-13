"use client";
import ActionButton from "@/app/components/ActionButton";

import { useCallback, useEffect, useRef, useState } from "react";
import { accountRequest, readApiError } from "../lib/api";
import { browserFetch } from "../lib/browser-request";
type Stats = { notice: string; total: number; items: { edition_date: string; title: string; source_region: string; participant_region: string; likes: number | null; comments: number | null }[] };
export default function NewsAnalytics() {
  const [data, setData] = useState<Stats | null>(null), [start, setStart] = useState(""), [end, setEnd] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(true);
  const active = useRef<AbortController | null>(null);
  function query() { const q = new URLSearchParams(); if (start) q.set("start", start); if (end) q.set("end", end); return q.toString(); }
  const load = useCallback((params: string) => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    return accountRequest<Stats>(`/admin/news/analytics?${params}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setData(result); setError(""); } })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
  }, []);
  useEffect(() => { void load(""); return () => active.current?.abort(); }, [load]);
  async function download() {
    setBusy(true); setError("");
    try {
      const token = localStorage.getItem("token");
      const response = await browserFetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/news/analytics/export?${query()}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(await readApiError(response));
      const url = URL.createObjectURL(await response.blob()), link = document.createElement("a");
      link.href = url; link.download = "지역뉴스_반응집계.xlsx"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="ui-panel account-form"><h2>지역 뉴스 반응 집계</h2>
    <p>{data?.notice || "갱신이 끝난 뉴스의 기사·지역별 집계를 확인합니다."}</p><p className="ui-description">최대 1년 보관 · 지역별 20명 미만 참여와 20건 미만 항목은 표시하지 않습니다. 댓글 원문·계정 정보는 포함하지 않습니다.</p>
    <form className="issue-actions" onSubmit={e => { e.preventDefault(); setBusy(true); setError(""); setData(null); void load(query()); }}><label>시작일<input type="date" value={start} onChange={e => setStart(e.target.value)} /></label><label>종료일<input type="date" value={end} onChange={e => setEnd(e.target.value)} /></label><ActionButton className="ui-button ui-button-secondary" isDisabled={busy} type="submit" variant="secondary" label="조회" /><ActionButton type="button" className="ui-button ui-button-primary" isDisabled={busy} onClick={download} variant="primary" label="Excel 다운로드" /></form>
    {error && <p role="alert">{error}</p>}{busy && <p role="status">처리 중…</p>}
    {data && <><p>전체 {data.total}행 중 최대 100행 미리보기 · 날짜·좋아요·댓글 순</p><div className="overflow-x-auto"><table><caption>기사별 반응 집계</caption><thead><tr>{["날짜", "기사", "기사 지역", "참여자 지역", "좋아요", "댓글"].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{data.items.map((r, i) => <tr key={i}><td>{r.edition_date}</td><td>{r.title}</td><td>{r.source_region}</td><td>{r.participant_region}</td><td>{r.likes ?? "표본 부족"}</td><td>{r.comments ?? "표본 부족"}</td></tr>)}</tbody></table></div>{!data.total && <p>아직 갱신 완료된 뉴스 집계가 없습니다. 다음 뉴스 교체 후 생성됩니다.</p>}</>}
  </section>;
}
