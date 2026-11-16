"use client";
import MemberInfoButton from "../../components/MemberInfoButton";
import ActionButton from "@/app/components/ActionButton";

import { todayInKorea } from "../../components/IssueBriefFields";
import { apiErrorMessage, readAllPages } from "../../lib/api";
import CertificationImage from "../../components/CertificationImage";

import { useState, useEffect, useCallback } from 'react';
import { browserAxios as axios } from "@/app/lib/browser-request";
import ServiceTitle from '../../components/ServiceTitle';
import { useRouter } from 'next/navigation';
import { useToast } from '@/app/components/ToastContext';

interface Mission {
  id: number;
  title: string;
  description: string;
  reward_points: number;
  mission_date: string;
  scheduled_publish_at?: string | null;
  is_active?: boolean;
}

interface Verification {
  user_id: number;
  can_view_member?: boolean;
  id: number;
  mission_id: number;
  user_email: string | null;
  user_nickname: string;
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
  const [accessDenied, setAccessDenied] = useState(false);
  const [missionsLoading, setMissionsLoading] = useState(true);
  const [verificationsLoading, setVerificationsLoading] = useState(true);
  const [missionsError, setMissionsError] = useState("");
  const [verificationsError, setVerificationsError] = useState("");

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPoints, setNewPoints] = useState(20);
  const [newDate, setNewDate] = useState(() => todayInKorea());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [rejectReason, setRejectReason] = useState('');
  const [rejectingId, setRejectingId] = useState<number | null>(null);

  const handleLoadError = useCallback((error: unknown) => {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 401 || status === 403) {
      setAccessDenied(true);
      router.replace(status === 401 ? "/login" : "/");
      return;
    }
  }, [router]);

  const fetchMissions = useCallback(async (token: string) => {
    return axios.get<Mission[] | { items: Mission[] }>(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/list`, {
        headers: { Authorization: `Bearer ${token}` }, timeout: 8000
      }).then(res => {
      const items = Array.isArray(res.data) ? res.data : res.data.items;
      if (!Array.isArray(items)) throw new Error("미션 목록 응답 오류");
      setMissions(items);
      setMissionsError("");
    }).catch(err => {
      setMissionsError("미션 목록을 불러오지 못했습니다.");
      handleLoadError(err);
    }).finally(() => { setMissionsLoading(false); });
  }, [handleLoadError]);

  const fetchVerifications = useCallback(async (token: string) => {
    return readAllPages<Verification>(async page => {
        const suffix = page > 1 ? `?page=${page}&limit=100` : "";
        const res = await axios.get<Verification[] | { items: Verification[] }>(`${process.env.NEXT_PUBLIC_API_URL}/missions/verifications${suffix}`, {
          headers: { Authorization: `Bearer ${token}` }, timeout: 8000
        });
        const items = Array.isArray(res.data) ? res.data : res.data.items;
        if (!Array.isArray(items)) throw new Error("심사 목록 응답 오류");
        return items;
      }).then(items => { setVerifications(items); setVerificationsError("");
    }).catch(err => {
      setVerificationsError("심사 목록을 불러오지 못했습니다.");
      handleLoadError(err);
    }).finally(() => { setVerificationsLoading(false); });
  }, [handleLoadError]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.replace('/login');
      return;
    }

    // 하드코딩 이메일 검증 로직 제거.
    // 백엔드의 fetchMissions / fetchVerifications 호출 결과에 따라 
    // 관리자가 아니면 서버에서 403 에러 등을 반환하며 방어합니다.
    fetchMissions(token);
    fetchVerifications(token);
  }, [router, fetchMissions, fetchVerifications]);

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const token = localStorage.getItem('token');

    try {
      const mission = {
        title: newTitle,
        description: newDesc,
        reward_points: newPoints,
        mission_date: newDate
      };
      const config = { headers: { Authorization: `Bearer ${token}` } };
      if (editingId !== null) {
        await axios.put(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/${editingId}`, mission, config);
      } else {
        await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/schedule`, { missions: [mission] }, config);
      }

      showToast(editingId !== null ? '미션을 수정했습니다.' : '선택한 날짜 오전 8시 공개로 예약했습니다.', 'success');
      setEditingId(null);
      setNewTitle('');
      setNewDesc('');
      fetchMissions(token!);
      setActiveTab('CREATE');
    } catch (error) {
      showToast(axios.isAxiosError(error) && typeof error.response?.data?.detail === 'string' ? error.response.data.detail : '미션 등록에 실패했습니다.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const startEdit = (mission: Mission) => {
    setEditingId(mission.id);
    setNewTitle(mission.title);
    setNewDesc(mission.description);
    setNewDate(mission.mission_date);
    setNewPoints(mission.reward_points);
  };

  const cancelEdit = () => {
    setEditingId(null); setNewTitle(''); setNewDesc(''); setNewPoints(20);
    setNewDate(todayInKorea());
  };

  const deleteMission = async (id: number) => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      await axios.delete(`${process.env.NEXT_PUBLIC_API_URL}/missions/admin/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (editingId === id) cancelEdit();
      setDeletingId(null);
      showToast('미션을 삭제했습니다.', 'success');
      await fetchMissions(token!);
    } catch (error) {
      showToast(axios.isAxiosError(error) && typeof error.response?.data?.detail === 'string' ? error.response.data.detail : '미션 삭제에 실패했습니다.', 'error');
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
    } catch (err) {
      console.error(err);
      const errorMsg = apiErrorMessage(axios.isAxiosError(err) ? err.response?.data : null, '처리 중 서버 오류가 발생했습니다.');
      showToast(errorMsg, 'error');
    }
  };

  //  [핵심 수정] DB에 /static/uploads 로 잘못 저장된 옛날 경로들을 자동으로 보정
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

  if (accessDenied) return null;

  return (
    <div className="ui-page min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800">
      <main className="max-w-[1000px] mx-auto p-4 sm:p-6 mt-6 space-y-8">
        
        {/* 관리자 배너 */}
        <section className="ui-hero">
          <div className="z-10">
            <div className="flex items-center gap-3 mb-2">

              <ServiceTitle icon="list_check" mascot={false}>데일리 미션 관리</ServiceTitle>
            </div>
            <p className="text-sm font-medium text-gray-500 ml-1">데일리 미션을 등록하고 유저들의 참여 사진을 심사합니다.</p>
          </div>


        </section>

        {/* 탭 네비게이션 */}
        <div className="ui-tabs admin-review-tabs" role="group" aria-label="미션 관리 보기">
          <button 
            onClick={() => setActiveTab("VERIFY")} 
            aria-pressed={activeTab === "VERIFY"}
          >
            사진 심사 대기열 {!verificationsLoading && !verificationsError && <span className="bg-red-100 text-red-600 text-xs px-2 py-0.5 rounded-full ml-1.5">{verifications.length}</span>}
          </button>
          <button 
            onClick={() => setActiveTab("CREATE")} 
            aria-pressed={activeTab === "CREATE"}
          >
            미션 등록 및 내역
          </button>
        </div>

        {/* 콘텐츠 영역 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* 심사 탭 */}
          {activeTab === 'VERIFY' && (
            <div className="lg:col-span-3 ui-panel">
              <h2 className="text-xl font-bold text-gray-900 mb-6 flex items-center gap-2">
                 유저 인증 심사
              </h2>
              
              {verificationsLoading ? <p role="status">심사 목록을 불러오는 중입니다...</p> : verificationsError ? (
                <div role="alert" className="ui-callout ui-callout-danger"><p>{verificationsError}</p><ActionButton type="button" className="ui-button ui-button-secondary mt-3" onClick={() => { setVerificationsLoading(true); void fetchVerifications(localStorage.getItem('token') || ''); }} variant="secondary" label="다시 불러오기" /></div>
              ) : verifications.length === 0 ? (
                <div className="text-center py-16 bg-gray-50 rounded-2xl">

                  <p className="text-sm font-bold text-gray-500">현재 대기 중인 인증 사진이 없습니다.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {verifications.map(v => (
                    <div key={v.id} className="ui-review-card group">
                      <div className="flex flex-wrap justify-between items-start gap-3 mb-3">
                        <div className="min-w-0 flex-1">
                          <div className="submission-author"><strong>{v.user_nickname || "동네 이웃"}</strong><span>{v.user_email || "이메일 미등록"}</span></div>
                          <h4 className="font-semibold text-gray-900 group-hover:text-blue-600 transition-colors">{v.mission_title}</h4>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-2"><span className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-yellow-100 text-yellow-700 shadow-sm">대기 중</span>{v.can_view_member && <MemberInfoButton userId={v.user_id} />}</div>
                      </div>
                      
                      <div className="w-full aspect-video bg-gray-100 rounded-xl mb-4 overflow-hidden border border-gray-200">
                        <CertificationImage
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
                          <button onClick={() => handleAction(v.id, 'APPROVED')} className="flex-1 bg-[#1D52C9] text-white text-sm font-bold py-2.5 rounded-xl hover:bg-[#1742A4] shadow-sm transition-colors">승인 (포인트 지급)</button>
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
                <form onSubmit={handleCreateMission} className="ui-panel space-y-5">
                  <div className="border-b border-gray-100 pb-3 mb-2">
                    <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                       {editingId !== null ? '미션 수정' : '새 미션 예약'}
                    </h3>
                  </div>
                  
                  {editingId === null && <ActionButton type="button" className="ui-button ui-button-secondary" onClick={() => { setNewTitle("동네 한 바퀴"); setNewDesc("동네를 가볍게 걷고 발견한 풍경이나 깨끗한 산책길을 직접 촬영해 인증해주세요. 다른 사람의 얼굴과 집 주소가 드러나지 않게 찍어주세요. 사진을 확인한 뒤 미션 참여가 승인됩니다."); }} variant="secondary" label="동네 한 바퀴 템플릿" />}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700 ml-1">진행 날짜</label>
                    <input type="date" required value={newDate} onChange={e => setNewDate(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white outline-none font-bold" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700 ml-1">미션 제목</label>
                    <input type="text" required placeholder="예: 텀블러 사용하기 " value={newTitle} onChange={e => setNewTitle(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white outline-none font-bold" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700 ml-1">상세 설명</label>
                    <textarea required placeholder="예: 개인 텀블러를 사용한 사진을 찍어주세요." rows={3} value={newDesc} onChange={e => setNewDesc(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white outline-none resize-none" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-yellow-700 ml-1">보상 포인트</label>
                    <input type="number" required min="0" value={newPoints} onChange={e => setNewPoints(Number(e.target.value))} className="w-full border border-yellow-300 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-yellow-500 bg-yellow-50 font-bold" />
                  </div>
                  <p className="ui-description">선택한 날짜 오전 8시에 자동 공개합니다(한국 시간). 오늘 오전 8시 이후 예약하면 약 1분 이내 공개됩니다. 공개된 미션은 날짜를 유지하면 바로 수정됩니다.</p>
                  <button type="submit" disabled={loading} className="w-full bg-[#1D52C9] text-white font-bold py-3.5 rounded-xl hover:bg-[#1742A4] shadow-md transition-all mt-4">
                    {loading ? '저장 중...' : editingId !== null ? '수정 저장' : '미션 등록하기'}
                  </button>
                  {editingId !== null && <ActionButton type="button" isDisabled={loading} className="ui-button ui-button-secondary" onClick={cancelEdit} variant="secondary" label="수정 취소" />}
                </form>
              </div>

              {/* 우측: 미션 내역 리스트 */}
              <div className="lg:col-span-2 ui-panel">
                <h3 className="text-xl font-bold text-gray-900 mb-6 flex items-center gap-2">
                   전체 미션 내역
                </h3>
                <p className="ui-description mb-4">참여 인증이 제출된 미션은 기록과 보상 보호를 위해 수정·삭제할 수 없습니다.</p>
                
                {missionsLoading ? <p role="status">미션 목록을 불러오는 중입니다...</p> : missionsError ? (
                  <div role="alert" className="ui-callout ui-callout-danger"><p>{missionsError}</p><ActionButton type="button" className="ui-button ui-button-secondary mt-3" onClick={() => { setMissionsLoading(true); void fetchMissions(localStorage.getItem('token') || ''); }} variant="secondary" label="다시 불러오기" /></div>
                ) : missions.length === 0 ? (
                  <div className="text-center py-12 bg-gray-50 rounded-2xl">
                    <p className="text-sm font-bold text-gray-500">등록된 데일리 미션이 없습니다.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {missions.map(m => (
                      <div key={m.id} className="bg-white p-5 rounded-2xl border border-gray-200 hover:border-blue-300 hover:shadow-md transition-all flex flex-wrap justify-between items-start gap-4 group">
                        <div className="min-w-0 w-full break-words">
                          <div className="flex flex-wrap items-center gap-2 mb-1.5">
                            <span className="text-[10px] font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-md">{m.mission_date}</span>
                            <h4 className="font-semibold text-gray-900 group-hover:text-blue-600 transition-colors">{m.title}</h4>
                            {m.scheduled_publish_at && <span className="ui-chip">오전 8시 예약</span>}
                          </div>
                          <p className="text-xs text-gray-500">{m.description}</p>
                        </div>
                        <span className="activity-reward shrink-0">
                          {m.reward_points}P 지급
                        </span>
                        <div className="flex flex-wrap gap-2 w-full min-w-0">
                          {deletingId === m.id ? <>
                            <span className="text-sm w-full">이 미션을 삭제할까요?</span>
                            <ActionButton type="button" isDisabled={loading} className="ui-button ui-button-secondary" onClick={() => setDeletingId(null)} variant="secondary" label="삭제 취소" />
                            <ActionButton type="button" isDisabled={loading} className="ui-button ui-button-danger" onClick={() => deleteMission(m.id)} variant="destructive" label="삭제 확정" />
                          </> : <>
                            <ActionButton type="button" isDisabled={loading} className="ui-button ui-button-secondary" onClick={() => startEdit(m)} variant="secondary" label="수정" />
                            <ActionButton type="button" isDisabled={loading} className="ui-button ui-button-secondary" onClick={() => setDeletingId(m.id)} variant="secondary" label="삭제" />
                          </>}
                        </div>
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
