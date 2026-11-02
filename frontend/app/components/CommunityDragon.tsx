"use client";

import { browserFetch as fetch } from "@/app/lib/browser-request";
import { useEffect, useState } from "react";
import Image from "next/image";

export default function CommunityDragon() {
  const [dragonPoint, setDragonPoint] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const fetchDragonStatus = async () => {
      setIsLoading(true); setFailed(false);
      try {
        // 백엔드의 새로운 다마고치 API 호출
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/community/dragon-status`);
        if (res.ok) {
          const data = await res.json();
          if (!Number.isFinite(data.current_dragon_point) || data.current_dragon_point < 0) throw new Error("Invalid energy");
          setDragonPoint(data.current_dragon_point);
        } else {
          setFailed(true);
        }
      } catch (error) {
        setFailed(true);
      } finally {
        setIsLoading(false);
      }
    };

    fetchDragonStatus();
  }, [attempt]);

  const STAGES = [
    { threshold: 0, name: "신비한 용의 알", image: "/용_알.png", color: "text-blue-500", desc: "주민들의 따뜻한 관심으로 알을 품어주세요! (방치하면 에너지가 떨어져요)" },
    { threshold: 100000, name: "깨어나는 아기 용", image: "/용_알에서깸.png", color: "text-indigo-500", desc: "알에 금이 가고 있어요! 조금만 더 힘을 모아주세요." },
    { threshold: 300000, name: "활기찬 꼬마 용", image: "/용_알에서나옴2.png", color: "text-blue-600", desc: "짜잔! 꼬마 용이 태어나 우리 동네를 응원하고 있어요." },
    { threshold: 1000000, name: "늠름한 어른 용", image: "/용_어른3.png", color: "text-blue-700", desc: "와우! 어른 용이 우리 동네를 지켜주러 왔어요." }
  ];

  const currentStageIndex = STAGES.findLastIndex(stage => dragonPoint >= stage.threshold) !== -1 
    ? STAGES.findLastIndex(stage => dragonPoint >= stage.threshold) 
    : 0;
  
  const currentStage = STAGES[currentStageIndex];
  const nextStage = STAGES[currentStageIndex + 1];

  const progressPercent = nextStage 
    ? Math.min(100, Math.max(0, ((dragonPoint - currentStage.threshold) / (nextStage.threshold - currentStage.threshold)) * 100))
    : 100;

  if (isLoading) return <div className="home-card animate-pulse h-48" />;
  if (failed) return <section className="home-card" aria-label="우리 동네 마스코트"><p role="status">마스코트 에너지를 불러오지 못했어요.</p><button className="seed-button seed-button-secondary" onClick={() => setAttempt(value => value + 1)}>에너지 다시 불러오기</button></section>;

  return (
    <section className="home-card home-dragon" aria-label="우리 동네 마스코트">
      <div className="home-dragon-image">
        <Image src={currentStage.image} alt={currentStage.name} fill sizes="112px" className="object-contain" />
      </div>
      <span className="home-badge">Lv.{currentStageIndex + 1} {currentStage.name}</span>
      <h2 className="mt-3">함께 키우는 우리 동네 마스코트</h2>
      <p>{currentStage.desc}</p>
      <p>현재 에너지 {dragonPoint.toLocaleString()} P</p>
      <progress value={progressPercent} max={100} aria-label="다음 진화 진행률" />
      <p>{nextStage ? `다음 진화까지 ${(nextStage.threshold - dragonPoint).toLocaleString()} P` : '최고 레벨 달성!'}</p>
    </section>
  );
}
