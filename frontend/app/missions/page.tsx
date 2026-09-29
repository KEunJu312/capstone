'use client';

import { useState, useEffect, ChangeEvent } from 'react';
import axios from 'axios';
import { useRouter } from 'next/navigation'; 
import { useToast } from '@/app/components/ToastContext';

interface Verification {
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  submitted_at: string;
  reject_reason?: string;
}

interface Mission {
  id: number;
  title: string;
  description: string;
  reward_points: number;
  mission_date: string;
}

export default function DailyMissionPage() {
  const router = useRouter(); 
  const { showToast } = useToast();

  const [mission, setMission] = useState<Mission | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isFetched, setIsFetched] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('token');
    
    if (!token) {
        showToast('로그인이 필요한 서비스입니다.', 'info');
        router.push('/login'); 
        return; 
    }

    axios.get(`${process.env.NEXT_PUBLIC_API_URL}/missions/daily`, { 
      headers: { Authorization: `Bearer ${token}` }
    })
    .then(res => {
      setMission(res.data.mission);
      setVerification(res.data.verification);
    })
    .catch(err => console.error('미션 로딩 실패', err))
    .finally(() => setIsFetched(true)); 
  }, [router, showToast]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setPhoto(file);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async () => {
    if (!photo || !mission) return;
    setIsLoading(true);

    const token = localStorage.getItem('token');
    const formData = new FormData();
    formData.append('file', photo);

    try {
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/${mission.id}/verify`, formData, {
        headers: { 
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${token}` 
        }
      });
      showToast('인증 제출 완료! 관리자 승인 대기 중입니다.', 'success');
      // 🌟 [수정됨] Invalid Date 방지를 위해 표준 시간(ISO) 포맷으로 저장
      setVerification({ status: 'PENDING', submitted_at: new Date().toISOString() });
    } catch (error) {
      showToast('제출에 실패했습니다.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isFetched) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
      <p className="text-gray-500 font-bold">오늘의 미션을 불러오는 중입니다...</p>
    </div>
  );

  if (!mission) return (
    <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-4">
      <div className="bg-white p-10 rounded-3xl shadow-sm border border-gray-100 text-center max-w-sm w-full">
        <span className="text-5xl block mb-4">💤</span>
        <h2 className="text-xl font-black text-gray-900 mb-2">미션이 없습니다.</h2>
        <p className="text-sm font-medium text-gray-500">오늘은 등록된 데일리 미션이 없습니다.<br/>내일 다시 와주세요!</p>
        <button onClick={() => router.push('/')} className="mt-6 w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 rounded-xl transition-colors">홈으로 돌아가기</button>
      </div>
    </div>
  );

  // 🌟 [수정됨] 안전한 날짜 포맷팅 함수 (Invalid Date 방지)
  const formatTime = (timeStr: string) => {
    if (!timeStr) return "";
    if (timeStr.includes("오전") || timeStr.includes("오후")) return timeStr;
    const date = new Date(timeStr.includes('Z') ? timeStr : timeStr + 'Z');
    return isNaN(date.getTime()) ? timeStr : date.toLocaleString('ko-KR');
  };
  
  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800 flex flex-col items-center pt-8 sm:pt-16 px-4">
      
      <div className="max-w-[450px] w-full space-y-6">
        {/* 🌟 [수정됨] 눈이 편안한 블루-인디고 그라데이션으로 변경 */}
        <div className="bg-gradient-to-br from-blue-500 to-indigo-600 p-8 rounded-3xl shadow-lg text-white text-center relative overflow-hidden">
          <div className="absolute -left-10 -top-10 w-32 h-32 bg-white/10 rounded-full blur-xl"></div>
          <div className="absolute right-0 bottom-0 w-24 h-24 bg-blue-300/20 rounded-full blur-xl"></div>
          
          <div className="relative z-10">
            <h1 className="text-sm font-bold bg-white/20 px-3 py-1 rounded-full w-fit mx-auto mb-3 backdrop-blur-sm shadow-sm flex items-center gap-1.5">
              <span>🎯</span> 오늘의 미션
            </h1>
            <h2 className="text-2xl font-black mb-3">{mission.title}</h2>
            <p className="text-blue-50 text-sm font-medium mb-6 leading-relaxed bg-black/10 p-3 rounded-xl backdrop-blur-sm">
              {mission.description}
            </p>
            {/* 🌟 [수정됨] 형광 노란색 대신 화이트 반투명 뱃지로 변경 */}
            <div className="inline-block bg-white/20 text-white border border-white/30 text-base font-black py-2 px-6 rounded-2xl shadow-sm backdrop-blur-sm">
              보상 {mission.reward_points}P
            </div>
          </div>
        </div>

        {/* 상태 및 폼 영역 */}
        <div className="w-full">
          {verification?.status === 'PENDING' && (
            <div className="bg-white border-2 border-yellow-300 p-8 rounded-3xl text-center shadow-sm relative overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-yellow-50 rounded-full"></div>
              <div className="text-5xl mb-4 relative z-10 animate-bounce">⏳</div>
              <h3 className="text-xl font-black text-yellow-600 mb-2 relative z-10">심사 대기 중입니다!</h3>
              <p className="text-sm font-bold text-gray-500 relative z-10">관리자가 확인 후 포인트를 지급해 드립니다.</p>
              {/* 🌟 [수정됨] Invalid Date 방지용 안전 포맷팅 함수 적용 */}
              <p className="text-xs text-gray-400 mt-4 bg-gray-50 py-2 rounded-lg font-medium relative z-10">
                제출 시간: {formatTime(verification.submitted_at)}
              </p>
            </div>
          )}

          {verification?.status === 'APPROVED' && (
            <div className="bg-white border-2 border-blue-400 p-8 rounded-3xl text-center shadow-sm relative overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-blue-50 rounded-full"></div>
              <div className="text-5xl mb-4 relative z-10 animate-pulse">🎉</div>
              <h3 className="text-xl font-black text-blue-600 mb-2 relative z-10">인증이 완료되었습니다!</h3>
              <div className="bg-blue-50 p-4 rounded-2xl mt-4 relative z-10 border border-blue-100">
                <p className="text-sm font-extrabold text-blue-800 mb-1">지급된 포인트</p>
                <p className="text-3xl font-black text-blue-600">+{mission.reward_points} P</p>
              </div>
            </div>
          )}

          {(!verification || verification.status === 'REJECTED') && (
            <div className="bg-white p-7 sm:p-8 rounded-3xl shadow-sm border border-gray-100">
              {verification?.status === 'REJECTED' && (
                <div className="bg-red-50 p-5 rounded-2xl mb-6 border border-red-200 relative overflow-hidden">
                  <div className="absolute left-0 top-0 w-1.5 h-full bg-red-500"></div>
                  <h3 className="font-black text-red-800 flex items-center gap-2 mb-2 text-base">
                    <span>⚠️</span> 인증이 반려되었습니다
                  </h3>
                  <p className="text-sm font-bold text-red-600 bg-white p-3 rounded-xl border border-red-100">사유: {verification.reject_reason}</p>
                  <p className="text-xs font-bold text-gray-500 mt-3">안내된 사유를 확인하고 조건에 맞게 다시 사진을 올려주세요.</p>
                </div>
              )}

              <div className="mb-6">
                <label className="block text-sm font-extrabold text-gray-900 mb-3">📸 인증 사진 업로드</label>
                {previewUrl ? (
                  <div className="relative group">
                    <img src={previewUrl} alt="미리보기" className="w-full aspect-square object-cover rounded-2xl border-2 border-blue-200 shadow-sm transition-opacity group-hover:opacity-90" />
                    <button onClick={() => { setPhoto(null); setPreviewUrl(null); }} className="absolute top-4 right-4 bg-gray-900/70 hover:bg-red-600 text-white w-8 h-8 rounded-full flex items-center justify-center font-bold backdrop-blur-sm transition-colors shadow-md">✕</button>
                  </div>
                ) : (
                  <label className="w-full aspect-square bg-gray-50 border-2 border-dashed border-gray-300 hover:border-blue-400 hover:bg-blue-50 rounded-2xl flex flex-col items-center justify-center cursor-pointer transition-colors group">
                    <span className="text-4xl mb-3 group-hover:scale-110 transition-transform drop-shadow-sm">📷</span>
                    <span className="text-sm font-bold text-gray-500 group-hover:text-blue-600 text-center px-4 leading-relaxed">
                      터치하여 사진을 선택하세요<br/>
                      <span className="text-xs font-medium text-gray-400 mt-1 block">오늘 날짜를 적은 메모와 함께 찍어주세요</span>
                    </span>
                    <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                )}
              </div>

              <button 
                onClick={handleSubmit} disabled={!photo || isLoading}
                className="w-full bg-gray-900 hover:bg-blue-600 disabled:bg-gray-200 disabled:text-gray-400 text-white font-black py-4 rounded-2xl shadow-md transition-all text-base"
              >
                {isLoading ? '인증 제출 중...' : (verification?.status === 'REJECTED' ? '수정 후 다시 인증하기' : '미션 인증 제출하기')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}