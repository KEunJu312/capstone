"use client";

import { useState, useEffect } from 'react';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useToast } from '@/app/components/ToastContext';

interface Mission {
  id: number;
  title: string;
  description: string;
  reward_points: number;
  mission_date: string;
}

interface Verification {
  id: number;
  mission_id: number;
  user_email: string;
  photo_url: string; 
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  submitted_at: string;
  reject_reason?: string;
  mission_title?: string;
}

export default function AdminMissionPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'VERIFY' | 'CREATE'>('VERIFY');
  const [missions, setMissions] = useState<Mission[]>([]);
  const [verifications, setVerifications] = useState<Verification[]>([]);
  const [loading, setLoading] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPoints, setNewPoints] = useState(20);
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);

  const [rejectReason, setRejectReason] = useState('');
  const [rejectingId, setRejectingId] = useState<number | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      return;
    }

    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.email !== 'admin@test.com') {
        showToast('관리자 전용 페이지입니다.', 'error');
        router.push('/');
        return;
      }
    } catch (e) {
      router.push('/');
    }

    fetchMissions(token);
    fetchVerifications(token);
  }, [router, showToast]);

  const fetchMissions = async (token: string) => {
    try {
      const res = await axios.get(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/list`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setMissions(res.data.items || res.data || []);
    } catch (err) {
      console.error("미션 목록 불러오기 실패:", err);
    }
  };

  const fetchVerifications = async (token: string) => {
    try {
      const res = await axios.get(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setVerifications(res.data.items || res.data || []);
    } catch (err) {
      console.error("심사 대기열 불러오기 실패:", err);
    }
  };

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const token = localStorage.getItem('token');

    try {
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/create`, {
        title: newTitle,
        description: newDesc,
        reward_points: newPoints,
        mission_date: newDate
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      showToast('새 데일리 미션이 등록되었습니다!', 'success');
      setNewTitle('');
      setNewDesc('');
      fetchMissions(token!);
      setActiveTab('VERIFY'); 
    } catch (error) {
      showToast('미션 등록에 실패했습니다.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (veriId: number, status: 'APPROVED' | 'REJECTED') => {
    const token = localStorage.getItem('token');
    
    try {
      if (status === 'APPROVED') {
        await axios.post(
          `${process.env.NEXT_PUBLIC_API_URL}/missions/verifications/${veriId}/approve`, 
          {}, 
          { headers: { Authorization: `Bearer ${token}` } }
        );
        showToast('승인되었습니다.', 'success');
      } else {
        if (!rejectReason.trim()) {
          showToast('반려 사유를 입력해주세요.', 'error');
          return;
        }
        await axios.post(
          `${process.env.NEXT_PUBLIC_API_URL}/missions/verifications/${veriId}/reject?reject_reason=${encodeURIComponent(rejectReason)}`, 
          {}, 
          { headers: { Authorization: `Bearer ${token}` } }
        );
        showToast('반려되었습니다.', 'success');
      }

      setRejectingId(null);
      setRejectReason('');
      fetchVerifications(token!);
    } catch (err: any) {
      console.error(err);
      const errorMsg = err.response?.data?.detail || '처리 중 서버 오류가 발생했습니다.';
      showToast(errorMsg, 'error');
    }
  };

  // 🌟 [핵심 수정] DB에 /static/uploads 로 잘못 저장된 옛날 경로들을 자동으로 보정
  const getImageUrl = (path: string | undefined | null) => {
    if (!path) return 'https://via.placeholder.com/400x300?text=No+Image';
    if (path.startsWith('http')) return path; 
    
    const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || '';
    let cleanPath = path.startsWith('/') ? path : `/${path}`;
    
    // 백엔드 설정에 맞게 /static 글자 제거
    if (cleanPath.startsWith('/static/uploads')) {
      cleanPath = cleanPath.replace('/static/uploads', '/uploads');
    }
    
    return `${baseUrl}${cleanPath}`;
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800">
      <main className="max-w-[1000px] mx-auto p-4 sm:p-6 mt-6 space-y-8">
        
        {/* 관리자 배너 */}
        <section className="relative overflow-hidden bg-gradient-to-r from-red-600 via-rose-500 to-orange-500 rounded-3xl p-8 sm:p-10 text-white shadow-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div className="z-10">
            <div className="flex items-center gap-3 mb-2">
              <span className="text-4xl">🎯</span>
              <h1 className="text-3xl font-black tracking-tight">데일리 미션 관리</h1>
            </div>
            <p className="text-sm font-medium text-red-100 opacity-90 ml-1">오늘의 미션을 등록하고 유저들의 참여 사진을 심사합니다.</p>
          </div>

          <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="absolute right-40 -top-10 w-32 h-32 bg-yellow-300/20 rounded-full blur-xl pointer-events-none"></div>
        </section>

        {/* 탭 네비게이션 */}
        <div className="flex gap-2 border-b border-gray-200 overflow-x-auto pb-0 scrollbar-hide">
          <button 
            onClick={() => setActiveTab("VERIFY")} 
            className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "VERIFY" ? "bg-white text-blue-600 shadow-[0_-4px_10px_rgba(37,99,235,0.1)] border border-b-0 border-blue-100" : "bg-gray-50 text-gray-500 hover:bg-white hover:text-gray-800 border border-b-0 border-gray-200"}`}
          >
            사진 심사 대기열 <span className="bg-red-100 text-red-600 text-xs px-2 py-0.5 rounded-full ml-1.5">{verifications.length}</span>
          </button>
          <button 
            onClick={() => setActiveTab("CREATE")} 
            className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "CREATE" ? "bg-white text-green-600 shadow-[0_-4px_10px_rgba(22,163,74,0.1)] border border-b-0 border-green-100" : "bg-gray-50 text-gray-500 hover:bg-white hover:text-gray-800 border border-b-0 border-gray-200"}`}
          >
            미션 등록 및 내역
          </button>
        </div>

        {/* 콘텐츠 영역 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* 심사 탭 */}
          {activeTab === 'VERIFY' && (
            <div className="lg:col-span-3 bg-white p-7 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
              <h2 className="text-xl font-black text-gray-900 mb-6 flex items-center gap-2">
                <span className="bg-blue-100 text-blue-600 p-2 rounded-xl text-lg">📷</span> 유저 인증 심사
              </h2>
              
              {verifications.length === 0 ? (
                <div className="text-center py-16 bg-gray-50 rounded-2xl">
                  <span className="text-4xl mb-3 block">✨</span>
                  <p className="text-sm font-bold text-gray-500">현재 대기 중인 인증 사진이 없습니다.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {verifications.map(v => (
                    <div key={v.id} className="bg-white p-5 rounded-2xl border border-gray-200 hover:border-blue-300 hover:shadow-md transition-all group flex flex-col justify-between">
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <p className="text-xs font-bold text-gray-500 bg-gray-100 px-2 py-1 rounded-md w-fit mb-1">{v.user_email}</p>
                          <h4 className="font-extrabold text-gray-900 group-hover:text-blue-600 transition-colors">{v.mission_title}</h4>
                        </div>
                        <span className="text-[10px] font-black px-2.5 py-1 rounded-md bg-yellow-100 text-yellow-700 shadow-sm shrink-0">대기 중</span>
                      </div>
                      
                      <div className="w-full aspect-video bg-gray-100 rounded-xl mb-4 overflow-hidden border border-gray-200">
                        <img 
                          src={getImageUrl(v.photo_url)} 
                          alt="인증사진" 
                          className="w-full h-full object-cover" 
                          onError={(e) => { e.currentTarget.src = "https://via.placeholder.com/400x300?text=Image+Not+Found"; }}
                        />
                      </div>

                      {rejectingId === v.id ? (
                        <div className="space-y-3 bg-red-50 p-4 rounded-xl border border-red-100">
                          <input 
                            type="text" 
                            placeholder="반려 사유 입력 (예: 메모 날짜 불일치)" 
                            value={rejectReason} 
                            onChange={e => setRejectReason(e.target.value)} 
                            className="w-full bg-white border border-red-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-500 outline-none"
                          />
                          <div className="flex gap-2">
                            <button onClick={() => setRejectingId(null)} className="flex-1 bg-white text-gray-600 border border-gray-200 text-xs font-bold py-2 rounded-lg hover:bg-gray-50">취소</button>
                            <button onClick={() => handleAction(v.id, 'REJECTED')} className="flex-1 bg-red-600 text-white text-xs font-bold py-2 rounded-lg hover:bg-red-700 shadow-sm">반려 확정</button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex gap-2 mt-auto">
                          <button onClick={() => setRejectingId(v.id)} className="flex-1 bg-white text-red-600 border-2 border-red-100 text-sm font-bold py-2.5 rounded-xl hover:bg-red-50 hover:border-red-300 transition-colors">반려</button>
                          <button onClick={() => handleAction(v.id, 'APPROVED')} className="flex-1 bg-blue-600 text-white text-sm font-bold py-2.5 rounded-xl hover:bg-blue-700 shadow-sm transition-colors">승인 (포인트 지급)</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 등록 및 내역 탭 */}
          {activeTab === 'CREATE' && (
            <>
              {/* 좌측: 새 미션 폼 */}
              <div className="lg:col-span-1">
                <form onSubmit={handleCreateMission} className="bg-white p-7 rounded-3xl border border-green-100 shadow-sm space-y-5 sticky top-24">
                  <div className="border-b border-gray-100 pb-3 mb-2">
                    <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                      <span className="text-xl">📝</span> 새 미션 등록
                    </h3>
                  </div>
                  
                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-gray-700 ml-1">진행 날짜</label>
                    <input type="date" required value={newDate} onChange={e => setNewDate(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white outline-none font-bold" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-gray-700 ml-1">미션 제목</label>
                    <input type="text" required placeholder="예: 텀블러 사용하기 🥤" value={newTitle} onChange={e => setNewTitle(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white outline-none font-bold" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-gray-700 ml-1">상세 설명</label>
                    <textarea required placeholder="예: 개인 텀블러를 사용한 사진을 찍어주세요." rows={3} value={newDesc} onChange={e => setNewDesc(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white outline-none resize-none" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-yellow-700 ml-1">보상 포인트</label>
                    <input type="number" required min="0" value={newPoints} onChange={e => setNewPoints(Number(e.target.value))} className="w-full border border-yellow-300 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-yellow-500 bg-yellow-50 font-bold" />
                  </div>
                  <button type="submit" disabled={loading} className="w-full bg-green-600 text-white font-bold py-3.5 rounded-xl hover:bg-green-700 shadow-md transition-all mt-4">
                    {loading ? '등록 중...' : '미션 등록하기'}
                  </button>
                </form>
              </div>

              {/* 우측: 미션 내역 리스트 */}
              <div className="lg:col-span-2 bg-white p-7 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
                <h3 className="text-xl font-black text-gray-900 mb-6 flex items-center gap-2">
                  <span className="bg-gray-100 p-2 rounded-xl text-lg">🗓️</span> 전체 미션 내역
                </h3>
                
                {missions.length === 0 ? (
                  <div className="text-center py-12 bg-gray-50 rounded-2xl">
                    <p className="text-sm font-bold text-gray-500">등록된 데일리 미션이 없습니다.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {missions.map(m => (
                      <div key={m.id} className="bg-white p-5 rounded-2xl border border-gray-200 hover:border-green-300 hover:shadow-md transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 group">
                        <div>
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="text-[10px] font-black bg-green-100 text-green-700 px-2 py-0.5 rounded-md">{m.mission_date}</span>
                            <h4 className="font-extrabold text-gray-900 group-hover:text-green-600 transition-colors">{m.title}</h4>
                          </div>
                          <p className="text-xs text-gray-500">{m.description}</p>
                        </div>
                        <span className="bg-blue-50 text-blue-600 text-sm font-black px-4 py-2 rounded-xl shrink-0">
                          {m.reward_points}P 지급
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

        </div>
      </main>
    </div>
  );
}