'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { browserAxios as axios } from "@/app/lib/browser-request";

interface Mission {
  id: number;
  title: string;
  reward_points: number;
}

interface Verification {
  status: string;
}

export default function HomeMissionWidget() {
  const [mission, setMission] = useState<Mission | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setIsLoggedIn(false);
      setIsLoading(false);
      return;
    }
    setIsLoggedIn(true);
    setIsLoading(true);
    setLoadError(false);
    let active = true;

    const fetchDailyMission = async () => {
      try {
        const res = await axios.get(`${process.env.NEXT_PUBLIC_API_URL}/missions/daily`, {
          headers: { Authorization: `Bearer ${token}` }, timeout: 8000
        });
        if (!active) return;
        setMission(res.data.mission);
        setVerification(res.data.verification);
      } catch (error) {
        if (!active) return;
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          if (localStorage.getItem('token') === token) {
            localStorage.removeItem('token');
            window.dispatchEvent(new Event('auth-changed'));
          }
          setIsLoggedIn(false);
          setMission(null);
          setVerification(null);
          return;
        }
        setLoadError(true);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    fetchDailyMission();
    return () => { active = false; };
  }, [retry]);

  if (isLoading) {
    return <div className="animate-pulse bg-gray-100 rounded-2xl h-28 w-full mb-6"></div>;
  }

  // 비로그인 상태일 때
  if (!isLoggedIn) {
    return (
      <div className="home-card home-mission">
        <div>
          <h2 className="text-lg font-bold text-blue-900 mb-1"> 데일리 미션</h2>
          <p className="text-sm text-blue-700">로그인하고 동네 미션에 참여해 포인트를 받아보세요!</p>
        </div>
        <Link href="/login" className="home-button">
          로그인하기
        </Link>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="home-card home-mission" role="alert">
        <div>
          <h2 className="text-lg font-bold text-blue-900 mb-1">데일리 미션</h2>
          <p className="text-sm text-blue-700">미션을 불러오지 못했습니다.</p>
        </div>
        <button type="button" className="home-button" onClick={() => setRetry(value => value + 1)}>
          다시 시도
        </button>
      </div>
    );
  }

  // 등록된 오늘 미션이 없을 때 (화면을 깔끔하게 유지하기 위해 숨김)
  if (!mission) {
    return null; 
  }

  // 상태별 색상 및 텍스트 설정 (기본값: 미참여)
  let statusColor = "bg-blue-600 hover:bg-blue-700 text-white";
  let statusText = "미션 참여하기";
  let badge = null;

  if (verification) {
    if (verification.status === 'PENDING') {
      statusColor = "bg-orange-100 text-orange-700 hover:bg-orange-200";
      statusText = "승인 대기 중";
      badge = <span className="bg-orange-500 text-white text-[10px] px-2 py-0.5 rounded-full font-bold ml-2">대기중</span>;
    } else if (verification.status === 'APPROVED') {
      statusColor = "bg-green-100 text-green-700 hover:bg-green-200";
      statusText = "완료 내역 보기";
      badge = <span className="bg-green-500 text-white text-[10px] px-2 py-0.5 rounded-full font-bold ml-2">완료</span>;
    } else if (verification.status === 'REJECTED') {
      statusColor = "bg-red-600 hover:bg-red-700 text-white";
      statusText = "다시 인증하기";
      badge = <span className="bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full font-bold ml-2">반려됨</span>;
    }
  }

  return (
    <div className="home-card home-mission">
      <div>
        <div className="flex items-center mb-1">
          <h2 className="text-lg font-extrabold text-gray-900"> 데일리 미션</h2>
          {badge}
        </div>
        <p className="text-gray-700 font-semibold">{mission.title}</p>
        <p className="mt-3"><strong className="activity-reward">+{mission.reward_points}P 지급</strong></p>
      </div>
      
      <Link 
        href="/missions" 
        className={`px-5 py-2.5 rounded-xl text-sm font-bold transition whitespace-nowrap w-full sm:w-auto text-center ${statusColor}`}
      >
        {statusText}
      </Link>
    </div>
  );
}
