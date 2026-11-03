"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/api";
type Journey = { approved_activities: number; next_goal: number | null; notice: string; followups: {id: number; title: string; due_on: string}[]; activities: {id: number; title: string}[] };
const prompts = ["오늘 발견한 동네의 좋은 점 하나를 나눠 볼까요?", "이웃에게 추천하고 싶은 산책길이 있나요?", "이번 주 함께할 주민 활동을 찾아보세요.", "우리 동네에서 새롭게 알게 된 장소가 있나요?", "이웃의 질문에 경험 하나를 보태 볼까요?"];
export default function CommunityReturn() {
  const [journey, setJourney] = useState<Journey | null>(null);
  const [prompt, setPrompt] = useState(prompts[0]);
  const [error, setError] = useState("");
  useEffect(() => {
    setPrompt(prompts[Math.floor((Date.now()+9*3600000)/86400000) % prompts.length]);
    let controller = new AbortController();
    const load = () => {
      controller.abort(); controller = new AbortController();
      const current = controller; setJourney(null); setError("");
      if (localStorage.getItem("token")) accountRequest<Journey>("/community/me", {signal:current.signal}).then(data => {
        if (!Array.isArray(data.followups) || !Array.isArray(data.activities)) throw new Error("활동 기록 응답을 확인하지 못했어요.");
        if (!current.signal.aborted) setJourney(data);
      }).catch(e => { if (!current.signal.aborted) setError(e.message); });
    };
    load(); window.addEventListener("auth-changed", load);
    return () => { controller.abort(); window.removeEventListener("auth-changed", load); };
  }, []);
  return <section className="home-card" aria-label="동네 한 바퀴"><header><h2>오늘 동네 한 바퀴</h2></header>
    <p>{prompt}</p><div className="issue-actions"><Link className="seed-button seed-button-secondary" href="/posts">동네 이야기 나누기</Link><Link className="seed-button seed-button-secondary" href="/volunteers">함께할 활동 찾기</Link></div>
    {error && <p role="status">내 활동 기록을 불러오지 못했어요. <Link href="/mypage">마이페이지에서 확인하기</Link></p>}
    {journey && <><p><strong>승인된 참여 {journey.approved_activities}회</strong>{journey.next_goal && ` · 다음 작은 목표 ${journey.next_goal}회`}</p><p className="seed-description">{journey.notice}</p>
      {!!journey.followups.length && <><h3>다시 확인할 생활 의견</h3><ul>{journey.followups.map(row => <li key={row.id}><Link className="home-row" href={`/posts/${row.id}`}>{row.title} · {row.due_on}</Link></li>)}</ul></>}
      {!!journey.activities.length && <><h3>내가 신청한 활동</h3><ul>{journey.activities.map(row => <li key={row.id}><Link className="home-row" href={`/volunteers/${row.id}`}>{row.title}</Link></li>)}</ul></>}
    </>}
  </section>;
}
