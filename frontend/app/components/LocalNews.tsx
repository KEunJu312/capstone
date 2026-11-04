"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import NewsPreview, { NewsArticle } from "./NewsPreview";

export default function LocalNews() {
  const [news, setNews] = useState<NewsArticle[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    return accountRequest<NewsArticle[]>("/news", { signal: controller.signal }).then(rows => {
      if (!Array.isArray(rows)) throw new Error("뉴스 응답을 확인하지 못했습니다.");
      if (!controller.signal.aborted) { setNews(rows.slice(0, 3)); setError(""); }
    }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
  }, []);
  useEffect(() => {
    const refresh = () => { setNews([]); setLoading(true); setError(""); void load(); };
    void load(); window.addEventListener("auth-changed", refresh);
    return () => { active.current?.abort(); window.removeEventListener("auth-changed", refresh); };
  }, [load]);
  return <section className="home-card" aria-label="지역 뉴스">
    <header><h2>오늘의 지역 뉴스</h2><Link href="/posts?tab=NEWS">더 보기 →</Link></header>
    {loading && <p role="status">뉴스를 불러오는 중입니다.</p>}
    {error && <p role="alert">{error} <button className="account-text-link" onClick={() => { setLoading(true); setError(""); void load(); }}>다시 불러오기</button></p>}
    <ul>{news.map(article => <li key={article.id} className="account-separator"><Link className="home-row" href={`/posts?tab=NEWS&article=${article.id}`}><NewsPreview article={article} /></Link></li>)}</ul>
    {!loading && !error && !news.length && <p className="home-empty">아직 수집된 뉴스가 없습니다.</p>}
  </section>;
}
