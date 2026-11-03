"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { externalLink } from "../lib/safe-links";
import type { RegionFilter } from "../lib/region";
import NewsPreview, { NewsArticle } from "./NewsPreview";
import CommentThread from "./CommentThread";
import SeedIcon from "./SeedIcon";

type Edition = { items: NewsArticle[]; edition_date: string | null; delayed: boolean };
export default function NewsBoard({ region }: { region: RegionFilter }) {
  const district = region === "all" ? "" : region.district;
  const [edition, setEdition] = useState<Edition | null>(null), [open, setOpen] = useState<number | null>(null);
  const [signedIn, setSignedIn] = useState(false), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async (clear = false) => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    if (clear) setEdition(null); setLoading(true); setError(""); setSignedIn(Boolean(localStorage.getItem("token")));
    try {
      const data = await accountRequest<Edition>(`/news/board${district ? `?district=${encodeURIComponent(district)}` : ""}`, { signal: controller.signal });
      if (!Array.isArray(data.items)) throw new Error("뉴스 응답을 확인하지 못했어요.");
      if (!controller.signal.aborted) {
        setEdition(data);
        setOpen(current => current && data.items.some(a => a.id === current) ? current : null);
      }
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [district]);
  useEffect(() => {
    setOpen(Number(new URLSearchParams(window.location.search).get("article")) || null); void load(true);
    const reset = () => { setOpen(null); void load(true); };
    window.addEventListener("auth-changed", reset);
    return () => { active.current?.abort(); window.removeEventListener("auth-changed", reset); };
  }, [load]);
  async function react(article: NewsArticle, reaction: "LIKE" | "DISLIKE") {
    if (busy) return; setBusy(true); setError(""); const generation = active.current;
    try {
      const selected = article.reaction === reaction ? null : reaction;
      await accountRequest(`/news/${article.id}/reaction`, { method: selected ? "PUT" : "DELETE", ...(selected ? { body: JSON.stringify({ reaction: selected }) } : {}) });
      if (generation === active.current) await load();
    } catch (e) { if (generation === active.current) setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="news-board" aria-label="오늘의 뉴스">
    <div className="seed-panel account-form">
      <h2>오늘의 뉴스</h2><p>매일 오전 8시(한국 시간)에 새 뉴스를 가져와요. 갱신이 완료되면 이전 뉴스와 댓글은 사라져요.</p>
      <p className="seed-description">{district ? `용인시와 ${district} 뉴스 각 3개` : "용인시·기흥구·수지구·처인구 뉴스 각 3개"}까지 보여드려요. 수집된 기사가 적으면 개수가 줄어들 수 있어요.</p>
      {edition?.edition_date && <p className="seed-description">현재 뉴스: {edition.edition_date}</p>}
      {edition?.delayed && <p role="status">새 뉴스 수집이 지연되어 이전 뉴스를 유지하고 있어요.</p>}
      <details className="seed-description"><summary>반응과 댓글의 보관 안내</summary><p>댓글·좋아요·싫어요는 공개 반응입니다. 갱신 후에는 기사별 합계와 소수 표본을 숨긴 지역별 집계만 최대 1년 보관해요. 수집 장애가 계속되면 이전 뉴스와 댓글은 최대 30일 후 삭제해요.</p></details>
    </div>
    {error && <p role="alert">{error} <button className="account-text-link" onClick={() => load()}>목록 새로고침</button></p>}
    {loading && <p role="status">뉴스를 불러오고 있어요.</p>}
    {edition?.items.map(article => <article key={article.id} className="news-card block p-6 rounded-2xl shadow-sm border border-gray-100 bg-white transition-all hover:border-blue-300">
      <button type="button" className="news-open" aria-expanded={open === article.id} aria-controls={`news-${article.id}`} onClick={() => setOpen(open === article.id ? null : article.id)}><NewsPreview article={article} /></button>
      {open === article.id && <div id={`news-${article.id}`} className="news-detail">
        <p>{article.description}</p><a className="account-text-link" href={externalLink(article.link) || undefined} target="_blank" rel="noopener noreferrer">언론사에서 기사 전문 읽기 ↗</a>
        {signedIn ? <div className="news-actions" role="group" aria-label={`${article.title} 반응`}>
          <button className="seed-button seed-button-secondary" disabled={busy} aria-pressed={article.reaction === "LIKE"} onClick={() => react(article, "LIKE")}><SeedIcon name="heart" />좋아요 {article.like_count}</button>
          <button className="seed-button seed-button-secondary" disabled={busy} aria-pressed={article.reaction === "DISLIKE"} onClick={() => react(article, "DISLIKE")}><span aria-hidden="true">👎</span>싫어요 {article.dislike_count}</button>
        </div> : <p><Link className="account-text-link" href="/login">로그인하고 반응 남기기</Link></p>}
        <CommentThread kind="news" id={article.id} onChange={() => { void load(); }} />
      </div>}
    </article>)}
    {!loading && !error && edition?.items.length === 0 && <p className="home-empty">아직 수집된 뉴스가 없어요.</p>}
  </section>;
}
