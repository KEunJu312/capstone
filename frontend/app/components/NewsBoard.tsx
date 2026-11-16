"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { externalLink } from "../lib/safe-links";
import type { RegionFilter } from "../lib/region";
import NewsPreview, { NewsArticle } from "./NewsPreview";
import CommentThread from "./CommentThread";
import ServiceIcon from "./ServiceIcon";
import ContentLoading from "./ContentLoading";

type Edition = { items: NewsArticle[]; edition_date: string | null; delayed: boolean };
export default function NewsBoard({ region, search = "" }: { region: RegionFilter; search?: string }) {
  const district = region === "all" ? "" : region.district;
  const [edition, setEdition] = useState<Edition | null>(null), [open, setOpen] = useState<number | null>(null);
  const [signedIn, setSignedIn] = useState(false), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const selection = JSON.stringify([district, search]);
  const [previousSelection, setPreviousSelection] = useState(selection);
  if (previousSelection !== selection) { setPreviousSelection(selection); setEdition(null); setOpen(null); setBusy(false); setLoading(true); setError(""); }
  const load = useCallback((initialArticle?: number | null) => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    const token = localStorage.getItem("token");
    const params = new URLSearchParams();
    if (district) params.set("district", district);
    if (search) params.set("search", search);
    return accountRequest<Edition>(`/news/board${params.size ? `?${params}` : ""}`, { signal: controller.signal }).then(data => {
      if (!Array.isArray(data.items)) throw new Error("뉴스 응답을 확인하지 못했습니다.");
      if (!controller.signal.aborted) {
        setEdition(data); setError(""); setSignedIn(Boolean(token));
        setOpen(current => { const candidate = initialArticle === undefined ? current : initialArticle; return candidate && data.items.some(a => a.id === candidate) ? candidate : null; });
      }
    }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
  }, [district, search]);
  useEffect(() => {
    void load(Number(new URLSearchParams(window.location.search).get("article")) || null);
    const reset = () => { setEdition(null); setOpen(null); setBusy(false); setLoading(true); setError(""); setSignedIn(false); void load(); };
    window.addEventListener("auth-changed", reset);
    return () => { active.current?.abort(); window.removeEventListener("auth-changed", reset); };
  }, [load]);
  async function react(article: NewsArticle) {
    if (busy) return; setBusy(true); setError(""); const generation = active.current;
    const selected = article.reaction === "LIKE" ? null : "LIKE";
    const optimistic: NewsArticle = { ...article, reaction: selected, like_count: Math.max(0, article.like_count + (selected ? 1 : -1)) };
    setEdition(current => current && ({ ...current, items: current.items.map(row => row.id === article.id ? optimistic : row) }));
    try {
      const result = await accountRequest<{like_count?: number}>(`/news/${article.id}/reaction`, { method: selected ? "PUT" : "DELETE", ...(selected ? { body: JSON.stringify({ reaction: selected }) } : {}) });
      if (generation === active.current && typeof result.like_count === "number") {
        setEdition(current => current && ({ ...current, items: current.items.map(row => row.id === article.id ? { ...row, like_count: result.like_count! } : row) }));
      }
    } catch (e) {
      if (generation === active.current) {
        setEdition(current => current && ({ ...current, items: current.items.map(row => row.id === article.id ? { ...row, reaction: article.reaction, like_count: article.like_count } : row) }));
        setError((e as Error).message);
      }
    } finally { if (generation === active.current) setBusy(false); }
  }
  function updateComments(id: number, delta: number) {
    setEdition(current => current && ({ ...current, items: current.items.map(row => row.id === id ? { ...row, comment_count: Math.max(0, row.comment_count + delta) } : row) }));
  }
  return <section className="news-board" aria-label="오늘의 뉴스">
    <div className="news-heading">
      <h2>오늘의 뉴스</h2><p className="ui-description">매일 오전 8시(한국 시간)에 뉴스가 새로고침됩니다.</p>
      {edition?.delayed && <p role="status">뉴스 수집이 지연되고 있습니다.</p>}
    </div>
    {error && <p role="alert">{error} <button className="account-text-link" onClick={() => { setLoading(true); setError(""); void load(); }}>목록 새로고침</button></p>}
    {loading && <ContentLoading label="뉴스를 불러오는 중입니다." />}
    {edition?.items.map(article => <article key={article.id} className="news-card block p-6 rounded-2xl shadow-sm border border-gray-100 bg-white transition-all hover:border-blue-300">
      <button type="button" className="news-open" aria-expanded={open === article.id} aria-controls={`news-${article.id}`} onClick={() => setOpen(open === article.id ? null : article.id)}><NewsPreview article={article} expanded={open === article.id} /></button>
      {open === article.id && <div id={`news-${article.id}`} className="news-detail">
        <a className="account-text-link" href={externalLink(article.link) || undefined} target="_blank" rel="noopener noreferrer">언론사에서 기사 전문 읽기 ↗</a>
        {signedIn ? <div className="news-actions" role="group" aria-label={`${article.title} 반응`}>
          <button className="ui-button ui-button-secondary" disabled={busy} aria-pressed={article.reaction === "LIKE"} onClick={() => react(article)}><ServiceIcon name="heart" />좋아요 {article.like_count}</button>
        </div> : <p><Link className="account-text-link" href="/login">로그인하고 반응 남기기</Link></p>}
        <CommentThread kind="news" id={article.id} onChange={delta => updateComments(article.id, delta)} />
      </div>}
    </article>)}
    {!loading && !error && edition?.items.length === 0 && <p className="home-empty">{search ? "검색 결과가 없습니다. 다른 검색어로 찾아보세요." : "최근 24시간 내 수집된 뉴스가 없습니다."}</p>}
  </section>;
}
