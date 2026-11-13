"use client";
import ActionButton from "@/app/components/ActionButton";


import Image from "next/image";
import { dragonStageIndex, dragonStages, useDragon } from "./DragonProvider";

export default function CommunityDragon() {
  const { points, failed, retry, show, motionClass } = useDragon();
  const dragonPoint = points ?? 0;
  const currentStageIndex = dragonStageIndex(dragonPoint);
  const currentStage = dragonStages[currentStageIndex];
  const nextStage = dragonStages[currentStageIndex + 1];

  const progressPercent = nextStage 
    ? Math.min(100, Math.max(0, ((dragonPoint - currentStage.threshold) / (nextStage.threshold - currentStage.threshold)) * 100))
    : 100;

  if (failed) return <section className="home-card" aria-label="우리 동네 마스코트"><p role="status">마스코트 에너지를 불러오지 못했어요.</p><ActionButton className="ui-button ui-button-secondary" onClick={retry} type="submit" variant="secondary" label="에너지 다시 불러오기" /></section>;

  if (points === null) return <div className="home-card animate-pulse h-48" aria-label="마스코트 불러오는 중" />;

  return (
    <section className="home-card home-dragon" aria-label="우리 동네 마스코트">
      <button type="button" className={`home-dragon-image ${motionClass}`} data-show-dragon aria-label="화면 마스코트 다시 표시" onClick={show}>
        <Image src={currentStage.image} alt={currentStage.name} fill sizes="112px" className={`object-contain dragon-motion dragon-${currentStage.motion}`} />
      </button>
      <span className="home-badge">Lv.{currentStageIndex + 1} {currentStage.name}</span>
      <h2 className="mt-3">함께 키우는 우리 동네 마스코트</h2>
      <p>{currentStage.desc}</p><p className="dragon-home-hint">마스코트를 누르면 화면에 함께 나타납니다.</p>
      <p>현재 에너지 {dragonPoint.toLocaleString()} P</p>
      <progress value={progressPercent} max={100} aria-label="다음 진화 진행률" />
      <p>{nextStage ? `다음 진화까지 ${(nextStage.threshold - dragonPoint).toLocaleString()} P` : '최고 레벨 달성!'}</p>
    </section>
  );
}
