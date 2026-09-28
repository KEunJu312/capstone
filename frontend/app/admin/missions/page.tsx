'use client';

import { useState, useEffect } from 'react';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useToast } from '@/app/components/ToastContext'; 

interface PendingVerification {
  id: number;
  mission_title: string;
  user_email: string;
  photo_url: string;
  submitted_at: string;
  mission_date: string;
}

interface Mission {
  id: number;
  title: string;
  description: string;
  reward_points: number;
  mission_date: string;
  is_active: boolean;
}

export default function AdminMissionDashboard() {
  const router = useRouter();
  
  const [activeTab, setActiveTab] = useState<'verifications' | 'manage'>('verifications');
  
  const [verifications, setVerifications] = useState<PendingVerification[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedImage, setSelectedImage] = useState<string | null>(null); 
  const [scale, setScale] = useState(1);

  const { showToast } = useToast(); 

  const [newMission, setNewMission] = useState({
    title: '',
    description: '',
    reward_points: 20,
    mission_date: new Date().toISOString().split('T')[0], 
  });

  const fetchData = async () => {
    const token = localStorage.getItem('token');
    if (!token) return router.push('/login');

    try {
      const [verificationsRes, missionsRes] = await Promise.all([
        axios.get(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/list`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      setVerifications(verificationsRes.data);
      setMissions(missionsRes.data);
    } catch (error: any) {
      if (error.response?.status === 403) {
        showToast('관리자 권한이 없습니다.', 'error');
        router.push('/');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleApprove = async (id: number) => {
    if (!confirm('이 인증을 승인하고 포인트를 지급하시겠습니까?')) return;
    try {
      const token = localStorage.getItem('token');
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications/${id}/approve`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast('승인 완료 및 포인트가 지급되었습니다!', 'success'); 
      fetchData(); 
    } catch (error: any) {
      showToast(error.response?.data?.detail || '처리에 실패했습니다.', 'error'); 
    }
  };

  const handleReject = async (id: number) => {
    const reason = prompt('반려 사유를 입력해주세요: (예: 사진 흐림, 조건 불충족 등)');
    if (!reason) return;
    try {
      const token = localStorage.getItem('token');
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications/${id}/reject?reject_reason=${encodeURIComponent(reason)}`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast('반려 처리 완료!', 'success');
      fetchData(); 
    } catch (error) {
      showToast('처리에 실패했습니다.', 'error');
    }
  };

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMission.title || !newMission.description || !newMission.mission_date) {
      return showToast('모든 항목을 입력해주세요.', 'error');
    }

    try {
      const token = localStorage.getItem('token');
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/create`, newMission, {
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast('새로운 미션이 등록되었습니다!', 'success');
      setNewMission({ title: '', description: '', reward_points: 20, mission_date: newMission.mission_date });
      fetchData(); 
    } catch (error: any) {
      showToast(error.response?.data?.detail || '미션 등록에 실패했습니다.', 'error');
    }
  };

  if (isLoading) return <div className="p-10 text-center">데이터를 불러오는 중...</div>;

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">🎯 데일리 미션 관리</h1>
      </div>

      <div className="flex gap-4 border-b border-gray-200 mb-6">
        <button 
          onClick={() => setActiveTab('verifications')}
          className={`pb-3 px-2 font-bold text-lg transition-colors ${activeTab === 'verifications' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-gray-400 hover:text-gray-600'}`}
        >
          사진 심사 대기열 ({verifications.length})
        </button>
        <button 
          onClick={() => setActiveTab('manage')}
          className={`pb-3 px-2 font-bold text-lg transition-colors ${activeTab === 'manage' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-gray-400 hover:text-gray-600'}`}
        >
          미션 등록 및 내역
        </button>
      </div>

      {activeTab === 'verifications' && (
        <>
          {verifications.length === 0 ? (
            <div className="bg-gray-50 p-10 rounded-2xl text-center text-gray-500">
              현재 승인 대기 중인 미션이 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {verifications.map((v) => (
                <div key={v.id} className="border border-gray-200 rounded-2xl overflow-hidden shadow-sm bg-white">
                  <img 
                    src={`${process.env.NEXT_PUBLIC_API_URL}${v.photo_url}`} 
                    alt="인증 사진" 
                    className="w-full h-48 object-cover bg-gray-100 cursor-pointer hover:opacity-90 transition-opacity" 
                    onClick={() => {
                      setSelectedImage(`${process.env.NEXT_PUBLIC_API_URL}${v.photo_url}`);
                      setScale(1);
                    }}
                  />
                  <div className="p-4">
                    <h3 className="font-bold text-lg text-blue-600 mb-1">{v.mission_title}</h3>
                    <p className="text-sm text-gray-600 mb-1">유저: {v.user_email}</p>
                    <p className="text-xs text-gray-400 mb-4">제출일시: {v.submitted_at}</p>
                    <div className="flex gap-2">
                      <button onClick={() => handleApprove(v.id)} className="flex-1 bg-green-500 hover:bg-green-600 text-white font-bold py-2 rounded-xl transition">승인</button>
                      <button onClick={() => handleReject(v.id)} className="flex-1 bg-red-100 hover:bg-red-200 text-red-600 font-bold py-2 rounded-xl transition">반려</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {activeTab === 'manage' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 bg-white p-6 rounded-2xl border border-gray-200 shadow-sm h-fit">
            <h2 className="font-bold text-lg mb-4 flex items-center gap-2">📝 새 미션 등록</h2>
            <form onSubmit={handleCreateMission} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">진행 날짜</label>
                <input 
                  type="date" 
                  value={newMission.mission_date} 
                  onChange={(e) => setNewMission({...newMission, mission_date: e.target.value})}
                  className="w-full p-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                  required 
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">미션 제목</label>
                <input 
                  type="text" placeholder="예: 텀블러 사용하기 🥤"
                  value={newMission.title} 
                  onChange={(e) => setNewMission({...newMission, title: e.target.value})}
                  className="w-full p-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                  required 
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">상세 설명</label>
                <textarea 
                  placeholder="예: 개인 텀블러를 사용한 사진을 찍어주세요." rows={3}
                  value={newMission.description} 
                  onChange={(e) => setNewMission({...newMission, description: e.target.value})}
                  className="w-full p-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none" 
                  required 
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">보상 포인트</label>
                <input 
                  type="number" min="0" step="10"
                  value={newMission.reward_points} 
                  onChange={(e) => setNewMission({...newMission, reward_points: parseInt(e.target.value)})}
                  className="w-full p-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                  required 
                />
              </div>
              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition">
                등록하기
              </button>
            </form>
          </div>

          <div className="lg:col-span-2">
            <h2 className="font-bold text-lg mb-4">📅 전체 미션 내역</h2>
            <div className="space-y-3">
              {missions.length === 0 ? (
                <div className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">등록된 미션이 없습니다.</div>
              ) : (
                missions.map(mission => (
                  <div key={mission.id} className="flex justify-between items-center p-4 bg-white border border-gray-200 rounded-xl hover:shadow-md transition">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-xs font-bold px-2 py-1 rounded ${
                          mission.mission_date === new Date().toISOString().split('T')[0] 
                            ? 'bg-green-100 text-green-700' 
                            : 'bg-gray-100 text-gray-600'
                        }`}>
                          {mission.mission_date}
                        </span>
                        <h3 className="font-bold text-gray-900">{mission.title}</h3>
                      </div>
                      <p className="text-sm text-gray-500 truncate max-w-sm">{mission.description}</p>
                    </div>
                    <div className="font-bold text-blue-600 bg-blue-50 px-3 py-1 rounded-full whitespace-nowrap">
                      {mission.reward_points}P
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {selectedImage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2 sm:p-6"
          onClick={() => { setSelectedImage(null); setScale(1); }}
        >
          <div 
            className="relative w-full h-full flex overflow-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => {
              if (e.deltaY < 0) setScale((prev) => Math.min(prev + 0.2, 5));
              else setScale((prev) => Math.max(prev - 0.2, 0.5));
            }}
          >
            <button 
              className="fixed top-6 right-8 text-white text-4xl font-bold hover:text-gray-300 z-[60] bg-black/50 w-12 h-12 rounded-full flex items-center justify-center"
              onClick={() => { setSelectedImage(null); setScale(1); }}
            >
              &times;
            </button>
            <img 
              src={selectedImage} 
              alt="확대된 인증 사진" 
              className="m-auto transition-all duration-150 ease-out shadow-2xl"
              style={{ height: `${scale * 85}vh`, maxWidth: "none", objectFit: "contain" }} 
            />
          </div>
          <div className="fixed bottom-10 left-1/2 -translate-x-1/2 bg-black/70 text-white px-5 py-2.5 rounded-full text-sm pointer-events-none z-[60] font-bold shadow-lg">
            마우스 휠로 확대/축소 ({(scale * 100).toFixed(0)}%)
          </div>
        </div>
      )}
    </div>
  );
}