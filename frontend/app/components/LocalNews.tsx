"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { externalLink } from "../lib/safe-links";

type Reaction = "INTERESTED" | "LESS";
type Article = { id: number; title: string; link: string; region: string; reaction: Reaction | null };
type Preferences = { interests: string[]; analytics_opt_in: boolean; topics: Record<string, string> };

export default function LocalNews() {
  const [news, setNews] = useState<Article[]>([]);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    setLoading(true); setError(""); setPreferences(null); setNews([]); setNotice("");
    const loggedIn = Boolean(localStorage.getItem("token")); setSignedIn(loggedIn);
    try {
      const rows = await accountRequest<Article[]>("/news", {signal:controller.signal});
      if (!Array.isArray(rows)) throw new Error("뉴스 응답을 확인하지 못했어요.");
      if (!controller.signal.aborted) setNews(rows);
      if (loggedIn) {
        const settings = await accountRequest<Preferences>("/users/me/interests", {signal:controller.signal});
        if (!Array.isArray(settings.interests) || !settings.topics) throw new Error("관심 설정을 확인하지 못했어요.");
        if (!controller.signal.aborted) setPreferences(settings);
      }
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => { void load(); window.addEventListener("auth-changed", load); return () => { active.current?.abort(); window.removeEventListener("auth-changed", load); }; }, [load]);
  async function react(article: Article, reaction: Reaction) {
    setPending(true); setError(""); setNotice("");
    const generation = active.current;
    try {
      const selected = article.reaction === reaction ? null : reaction;
      await accountRequest(`/news/${article.id}/reaction`, { method: selected ? "PUT" : "DELETE", ...(selected ? { body: JSON.stringify({ reaction: selected }) } : {}) });
      if (generation !== active.current) return;
      setNews(items => items.map(row => row.id === article.id ? { ...row, reaction: selected } : row));
      setNotice(selected === "LESS" ? "이 기사를 접었어요. 버튼을 다시 누르면 취소할 수 있어요." : selected ? "관심 반응을 저장했어요." : "반응을 취소했어요.");
    } catch (e) { if (generation === active.current) setError((e as Error).message); }
    finally { setPending(false); }
  }
  return <section className="home-card" aria-label="지역 뉴스">
    <header><h2>오늘의 지역 뉴스</h2></header>
    <p className="seed-description">{news[0]?.region || (signedIn ? "내 지역" : "용인시")} 소식 · 매일 수집한 기사예요.</p>
    {loading && <p role="status">뉴스를 불러오고 있어요.</p>}
    {error && <p role="alert">{error} <button className="account-text-link" disabled={pending} onClick={load}>다시 불러오기</button></p>}
    {notice && <p role="status">{notice}</p>}
    <ul>{news.map(article => <li key={article.id} className="account-separator">
      {article.reaction === "LESS" ? <p>덜 보고 싶은 기사로 접었어요.</p> : <a className="home-row" href={externalLink(article.link) || "#"} target="_blank" rel="noopener noreferrer"><span className="home-item">{article.title}</span></a>}
      {signedIn && <div className="issue-actions" role="group" aria-label={`${article.title} 관심 반응`}>
        <button className="seed-button seed-button-secondary" aria-pressed={article.reaction === "INTERESTED"} disabled={pending} onClick={() => react(article, "INTERESTED")}>관심 있어요</button>
        <button className="seed-button seed-button-secondary" aria-pressed={article.reaction === "LESS"} disabled={pending} onClick={() => react(article, "LESS")}>덜 보고 싶어요</button>
      </div>}
    </li>)}</ul>
    {!loading && !error && !news.length && <p className="home-empty">이 지역에 아직 수집된 뉴스가 없어요.</p>}
    {!signedIn && <p><Link href="/login">로그인하면 내 지역 소식에 관심을 남길 수 있어요.</Link></p>}
    {preferences && <details className="issue-optional"><summary>내 관심 분야와 통계 참여 설정</summary>
      <form className="account-form" onSubmit={async e => { e.preventDefault(); const generation = active.current; setPending(true); setError(""); try {
        const saved = await accountRequest<Preferences>("/users/me/interests", { method: "PUT", body: JSON.stringify({ interests: preferences.interests, analytics_opt_in: preferences.analytics_opt_in }) });
        if (generation === active.current) { setPreferences(saved); setNotice("관심 설정을 저장했어요."); }
      } catch (e) { if (generation === active.current) setError((e as Error).message); } finally { setPending(false); } }}>
        <fieldset className="account-form" disabled={pending}><legend>관심 있는 동네 생활 (선택)</legend>
          {Object.entries(preferences.topics).map(([key, label]) => <label className="account-checkbox" key={key}><input type="checkbox" checked={preferences.interests.includes(key)} onChange={e => setPreferences({ ...preferences, interests: e.target.checked ? [...preferences.interests, key] : preferences.interests.filter(value => value !== key) })} /> {label}</label>)}
          <label className="account-checkbox"><input type="checkbox" checked={preferences.analytics_opt_in} onChange={e => setPreferences({ ...preferences, analytics_opt_in: e.target.checked })} /> 지역별 관심 통계에 참여할게요 (선택)</label>
          <p className="seed-description">동의하면 선택한 관심 분야와 최근 30일 뉴스 반응을 콘텐츠·상품 구성 참고용 통계에 사용해요. 20명 미만 항목은 공개하지 않으며 개인별 광고 타기팅에는 사용하지 않아요. 체크를 해제하고 저장하면 통계 참여를 철회할 수 있어요.</p>
          <button className="seed-button seed-button-primary">관심 설정 저장</button>
        </fieldset>
      </form>
    </details>}
  </section>;
}
