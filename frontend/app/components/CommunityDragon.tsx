"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

export default function CommunityDragon() {
  const [dragonPoint, setDragonPoint] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchDragonStatus = async () => {
      try {
        // 백엔드의 새로운 다마고치 API 호출
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/community/dragon-status`);
        if (res.ok) {
          const data = await res.json();
          setDragonPoint(data.current_dragon_point);
        } else {
          setDragonPoint(1200); 
        }
      } catch (error) {
        setDragonPoint(1200); 
      } finally {
        setIsLoading(false);
      }
    };

    fetchDragonStatus();
  }, []);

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

  if (isLoading) return <div className="animate-pulse bg-blue-50 h-48 rounded-3xl w-full"></div>;

  return (
    <div className="bg-gradient-to-br from-blue-50 to-indigo-100 p-6 sm:p-8 rounded-3xl shadow-sm border border-blue-200 relative overflow-hidden">
      <div className="absolute -top-10 -right-10 w-32 h-32 bg-white opacity-60 rounded-full blur-2xl"></div>
      <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-blue-200 opacity-30 rounded-full blur-2xl"></div>

      <div className="relative z-10 flex flex-col sm:flex-row items-center gap-6 sm:gap-10">
        
        {/* 🌟 수정된 이미지 영역: 검은색 제거 및 하늘색 그라데이션 적용 */}
        <div className="relative flex-shrink-0 w-32 h-32 sm:w-40 sm:h-40 bg-gradient-to-b from-blue-50 to-white rounded-full flex items-center justify-center shadow-lg border-4 border-white overflow-hidden group">
          <Image 
            src={currentStage.image} 
            alt={currentStage.name} 
            fill 
            sizes="(max-width: 640px) 128px, 160px"
            className="object-contain p-3 group-hover:scale-110 transition-transform duration-500"
          />
        </div>

        <div className="flex-1 w-full text-center sm:text-left">
          <div className="inline-block bg-white/90 backdrop-blur-sm px-3 py-1 rounded-lg text-xs font-black text-blue-700 mb-2 border border-blue-200 shadow-sm">
            Lv.{currentStageIndex + 1} {currentStage.name}
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-gray-900 mb-2">
            함께 키우는 <span className="text-blue-600">우리 동네 마스코트</span>
          </h2>
          <p className="text-sm font-bold text-gray-600 mb-5">
            {currentStage.desc}
          </p>

          <div className="mb-2 flex justify-between text-xs font-black text-gray-500">
            <span>현재 에너지 {dragonPoint.toLocaleString()} P</span>
            <span>{nextStage ? `다음 진화까지 ${(nextStage.threshold - dragonPoint).toLocaleString()} P` : '최고 레벨 달성!'}</span>
          </div>
          <div className="w-full bg-white/60 h-4 rounded-full overflow-hidden border border-blue-200/50 shadow-inner">
            <div 
              className="h-full bg-gradient-to-r from-blue-400 to-indigo-500 rounded-full transition-all duration-1000 ease-out relative"
              style={{ width: `${progressPercent}%` }}
            >
              <div className="absolute inset-0 bg-white/20 w-full h-full animate-[shimmer_2s_infinite]"></div>
            </div>
          </div>
        </div>
      </div>
      
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
      `}} />
    </div>
  );
}