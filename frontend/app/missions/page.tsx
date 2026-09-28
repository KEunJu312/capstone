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
      setVerification({ status: 'PENDING', submitted_at: new Date().toLocaleString() });
    } catch (error) {
      showToast('제출에 실패했습니다.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isFetched) return <div className="p-4 text-center mt-10">로딩 중...</div>;
  if (!mission) return <div className="p-4 text-center mt-10 text-gray-500 font-bold">오늘은 등록된 데일리 미션이 없습니다. 내일 다시 와주세요! 💤</div>;
  
  return (
    <div className="max-w-md mx-auto w-full min-h-screen bg-gray-50 flex flex-col items-center pt-10 px-4">
      <h1 className="text-2xl font-bold mb-2">오늘의 미션 🎯</h1>
      
      <div className="bg-white p-6 rounded-2xl shadow-sm w-full text-center mt-4 border border-gray-100">
        <h2 className="text-xl font-semibold text-gray-800 mb-2">{mission.title}</h2>
        <p className="text-gray-600 text-sm mb-4">{mission.description}</p>
        <div className="inline-block bg-green-100 text-green-800 text-sm font-bold py-1.5 px-4 rounded-full">
          보상 {mission.reward_points}P
        </div>
      </div>

      <div className="mt-6 w-full">
        {verification?.status === 'PENDING' && (
          <div className="bg-yellow-50 border border-yellow-200 p-6 rounded-2xl text-center">
            <div className="text-4xl mb-3">🟡</div>
            <h3 className="font-bold text-yellow-800 mb-1">관리자 승인 대기</h3>
            <p className="text-sm text-yellow-600">제출 시간: {verification.submitted_at}</p>
          </div>
        )}

        {verification?.status === 'APPROVED' && (
          <div className="bg-green-50 border border-green-200 p-6 rounded-2xl text-center">
            <div className="text-4xl mb-3">🟢</div>
            <h3 className="font-bold text-green-800 mb-1">인증 승인 완료</h3>
            <p className="text-sm text-green-600">+{mission.reward_points}P 지급이 완료되었습니다!</p>
          </div>
        )}

        {(!verification || verification.status === 'REJECTED') && (
          <div className="bg-white p-6 rounded-2xl shadow-sm">
            {verification?.status === 'REJECTED' && (
              <div className="bg-red-50 p-4 rounded-xl mb-6">
                <h3 className="font-bold text-red-800 flex items-center gap-2">
                  <span>🔴</span> 인증 반려
                </h3>
                <p className="text-sm text-red-600 mt-1">사유: {verification.reject_reason}</p>
                <p className="text-xs text-gray-500 mt-2">조건에 맞게 다시 사진을 올려주세요.</p>
              </div>
            )}

            {previewUrl ? (
              <img src={previewUrl} alt="미리보기" className="w-full h-48 object-cover rounded-xl mb-4" />
            ) : (
              <div className="w-full h-48 bg-gray-100 border-2 border-dashed border-gray-300 rounded-xl flex items-center justify-center mb-4 text-gray-500 text-sm">
                오늘 날짜를 적은 메모와 함께<br/>사진을 찍어주세요
              </div>
            )}

            <input 
              type="file" accept="image/*" onChange={handleFileChange}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-green-50 file:text-green-700 hover:file:bg-green-100 mb-4"
            />

            <button 
              onClick={handleSubmit} disabled={!photo || isLoading}
              className="w-full bg-gray-800 hover:bg-black disabled:bg-gray-300 text-white font-bold py-3 rounded-xl transition-colors"
            >
              {isLoading ? '제출 중...' : (verification?.status === 'REJECTED' ? '다시 인증하기' : '인증 요청하기')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}