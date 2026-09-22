'use client';

import { useState, useEffect } from 'react';
import axios from 'axios';
import { useRouter } from 'next/navigation';

interface PendingVerification {
  id: number;
  mission_title: string;
  user_email: string;
  photo_url: string;
  submitted_at: string;
  mission_date: string;
}

export default function AdminMissionDashboard() {
  const router = useRouter();
  const [verifications, setVerifications] = useState<PendingVerification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const [scale, setScale] = useState(1); // 🌟 [추가] 이미지 확대 배율 상태 (기본 1배)

  const fetchVerifications = async () => {
    const token = localStorage.getItem('token');
    if (!token) return router.push('/login');

    try {
      const res = await axios.get(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setVerifications(res.data);
    } catch (error: any) {
      if (error.response?.status === 403) {
        alert('관리자 권한이 없습니다.');
        router.push('/');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchVerifications();
  }, []);

  const handleApprove = async (id: number) => {
    if (!confirm('이 인증을 승인하고 포인트를 지급하시겠습니까?')) return;
    try {
      const token = localStorage.getItem('token');
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications/${id}/approve`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('승인 완료!');
      fetchVerifications(); // 목록 새로고침
    } catch (error) {
      alert('처리에 실패했습니다.');
    }
  };

  const handleReject = async (id: number) => {
    const reason = prompt('반려 사유를 입력해주세요: (예: 사진 흐림, 조건 불충족 등)');
    if (!reason) return; // 취소 누르면 중단

    try {
      const token = localStorage.getItem('token');
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications/${id}/reject?reject_reason=${encodeURIComponent(reason)}`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('반려 처리 완료!');
      fetchVerifications(); // 목록 새로고침
    } catch (error) {
      alert('처리에 실패했습니다.');
    }
  };

  if (isLoading) return <div className="p-10 text-center">목록을 불러오는 중...</div>;

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h1 className="text-2xl font-bold mb-6">데일리 미션 심사 대기열 📋</h1>

      {verifications.length === 0 ? (
        <div className="bg-gray-50 p-10 rounded-2xl text-center text-gray-500">
          현재 승인 대기 중인 미션이 없습니다.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {verifications.map((v) => (
            <div key={v.id} className="border border-gray-200 rounded-2xl overflow-hidden shadow-sm bg-white">
              {/* 🌟 [수정] cursor-pointer와 onClick 이벤트 추가 */}
              <img 
                src={`${process.env.NEXT_PUBLIC_API_URL}${v.photo_url}`} 
                alt="인증 사진" 
                className="w-full h-48 object-cover bg-gray-100 cursor-pointer hover:opacity-90 transition-opacity" 
                onClick={() => {
                    setSelectedImage(`${process.env.NEXT_PUBLIC_API_URL}${v.photo_url}`)
                    setScale(1);
                }}
              />
              <div className="p-4">
                <h3 className="font-bold text-lg text-blue-600 mb-1">{v.mission_title}</h3>
                <p className="text-sm text-gray-600 mb-1">유저: {v.user_email}</p>
                <p className="text-xs text-gray-400 mb-4">제출일시: {v.submitted_at}</p>
                
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleApprove(v.id)}
                    className="flex-1 bg-green-500 hover:bg-green-600 text-white font-bold py-2 rounded-xl transition"
                  >
                    승인 (포인트 지급)
                  </button>
                  <button 
                    onClick={() => handleReject(v.id)}
                    className="flex-1 bg-red-100 hover:bg-red-200 text-red-600 font-bold py-2 rounded-xl transition"
                  >
                    반려
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
{/* 🌟 [추가] 이미지 확대 모달 (selectedImage에 값이 있을 때만 화면을 덮음) */}
      {/* 🌟 [수정된 모달] 사진 자체가 물리적으로 커지고 스크롤이 생기는 찐(True) 줌 기능 */}
      {selectedImage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2 sm:p-6"
          onClick={() => { setSelectedImage(null); setScale(1); }}
        >
          {/* 전체를 덮는 스크롤 가능한 캔버스 */}
          <div 
            className="relative w-full h-full flex overflow-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()} // 사진 영역 안쪽 배경 클릭 시 닫히지 않음
            onWheel={(e) => {
              // 휠 이벤트로 배율만 계산
              if (e.deltaY < 0) {
                setScale((prev) => Math.min(prev + 0.2, 5)); // 최대 5배
              } else {
                setScale((prev) => Math.max(prev - 0.2, 0.5)); // 최소 0.5배
              }
            }}
          >
            {/* 닫기 버튼은 화면 우측 상단에 고정 */}
            <button 
              className="fixed top-6 right-8 text-white text-4xl font-bold hover:text-gray-300 z-[60] bg-black/50 w-12 h-12 rounded-full flex items-center justify-center"
              onClick={() => { setSelectedImage(null); setScale(1); }}
            >
              &times;
            </button>
            
            {/* 🌟 실제 사진: 
                m-auto를 주면 기본일 땐 정중앙에 있고, 커지면 자연스럽게 스크롤바가 생깁니다.
                height 자체가 scale에 곱해져서 진짜로 커집니다! 
            */}
            <img 
              src={selectedImage} 
              alt="확대된 인증 사진" 
              className="m-auto transition-all duration-150 ease-out shadow-2xl"
              style={{ 
                height: `${scale * 85}vh`, // 기본은 화면 높이의 85%, 확대하면 그 2~5배로 물리적으로 늘어남
                maxWidth: "none",          // 제한을 완전히 해제
                objectFit: "contain"
              }} 
            />
          </div>

          {/* 현재 줌 비율 안내 텍스트 (화면 하단에 고정) */}
          <div className="fixed bottom-10 left-1/2 -translate-x-1/2 bg-black/70 text-white px-5 py-2.5 rounded-full text-sm pointer-events-none z-[60] font-bold shadow-lg">
            마우스 휠로 확대/축소 ({(scale * 100).toFixed(0)}%)
          </div>
        </div>
      )}
    </div> // <-- 여기가 원래 있던 return 문의 가장 바깥쪽 닫는 div 입니다.
  );
}