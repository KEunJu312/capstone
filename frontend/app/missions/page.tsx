'use client';
import ActionButton from "@/app/components/ActionButton";

import Image from 'next/image';
import { apiErrorMessage } from '@/app/lib/api';
import VerificationNotice from '../components/VerificationNotice';
import SubmissionIdentity from '../components/SubmissionIdentity';

import { useState, useEffect, ChangeEvent } from 'react';
import { browserAxios as axios } from "@/app/lib/browser-request";
import ServiceIcon from '../components/ServiceIcon';
import ServiceTitle from '../components/ServiceTitle';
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
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Pair the browser resource with its cleanup on replacement/unmount.
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    
    if (!token) {
        showToast('로그인이 필요한 서비스입니다.', 'info');
        router.replace('/login');
        return; 
    }

    let active = true;
    axios.get<{ mission: Mission | null; verification: Verification | null }>(`${process.env.NEXT_PUBLIC_API_URL}/missions/daily`, { 
      headers: { Authorization: `Bearer ${token}` }
    })
    .then(res => {
      if (!active) return;
      setMission(res.data.mission);
      setVerification(res.data.verification);
    })
    .catch(() => { if (active) setLoadError(true); })
    .finally(() => { if (active) setIsFetched(true); });
    return () => { active = false; };
  }, [router, showToast, retry]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setPhoto(file);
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
      //  [수정됨] Invalid Date 방지를 위해 표준 시간(ISO) 포맷으로 저장
      setVerification({ status: 'PENDING', submitted_at: new Date().toISOString() });
    } catch (error) {
      showToast(axios.isAxiosError(error) && error.response ? apiErrorMessage(error.response?.data, '미션 인증을 제출하지 못했습니다.', error.response?.status) : '서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isFetched) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
      <p className="text-gray-500 font-bold">데일리 미션을 불러오는 중입니다...</p>
    </div>
  );

  if (loadError) return (
    <main className="ui-page mission-page">
      <VerificationNotice />
      <header className="ui-page-heading"><ServiceTitle icon="list_check">데일리 미션</ServiceTitle></header>
      <section className="ui-panel text-center" role="alert">
        <h2 className="text-xl font-black text-gray-900 mb-2">미션을 불러오지 못했습니다.</h2>
        <p className="text-sm font-medium text-gray-500">잠시 후 다시 시도해 주세요.</p>
        <ActionButton type="button" onClick={() => { setIsFetched(false); setLoadError(false); setRetry(value => value + 1); }} className="ui-button ui-button-primary mt-6" variant="primary" label="다시 시도" />
      </section>
    </main>
  );

  if (!mission) return (
    <main className="ui-page mission-page">
        <VerificationNotice />
      <header className="ui-page-heading"><ServiceTitle icon="list_check">데일리 미션</ServiceTitle></header>
      <section className="ui-panel text-center">

        <h2 className="text-xl font-black text-gray-900 mb-2">미션이 없습니다.</h2>
        <p className="text-sm font-medium text-gray-500">오늘은 등록된 데일리 미션이 없습니다.<br/>내일 다시 와주세요!</p>
        <button onClick={() => router.push('/')} className="mt-6 w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 rounded-xl transition-colors">홈으로 돌아가기</button>
      </section>
    </main>
  );

  //  [수정됨] 안전한 날짜 포맷팅 함수 (Invalid Date 방지)
  const formatTime = (timeStr: string) => {
    if (!timeStr) return "";
    if (timeStr.includes("오전") || timeStr.includes("오후")) return timeStr;
    const date = new Date(timeStr.includes('Z') ? timeStr : timeStr + 'Z');
    return isNaN(date.getTime()) ? timeStr : date.toLocaleString('ko-KR');
  };
  
  return (
    <main className="ui-page mission-page">
        <VerificationNotice />
      <header className="ui-page-heading">
        <ServiceTitle icon="list_check">데일리 미션</ServiceTitle>
      </header>
      <section className="ui-panel mission-summary">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <span className="ui-chip">오늘의 미션</span>
          <time className="text-sm text-gray-500">{mission.mission_date}</time>
        </div>
        <h2>{mission.title}</h2>
        <p className="mission-description">{mission.description}</p>
        <div className="mission-reward-row"><span>완료 보상</span><strong className="activity-reward">+{mission.reward_points.toLocaleString()} P</strong></div>
      </section>

      {verification?.status === 'PENDING' && (
        <section className="ui-panel mission-status" aria-live="polite">
          <span className="ui-chip ui-chip-warning">심사 대기</span>
          <h2>인증 사진을 확인하고 있어요</h2>
          <p>관리자가 확인한 후 포인트를 지급합니다.</p>
          <p className="text-xs">제출 시간: {formatTime(verification.submitted_at)}</p>
        </section>
      )}
      {verification?.status === 'APPROVED' && (
        <section className="ui-panel mission-status" aria-live="polite">
          <span className="ui-chip">인증 완료</span>
          <h2>오늘의 미션을 완료했어요</h2>
          <p>동네를 위한 작은 실천에 감사드려요.</p>
          <strong className="activity-reward">+{mission.reward_points.toLocaleString()} P 지급 완료</strong>
        </section>
      )}
      {(!verification || verification.status === 'REJECTED') && (
        <section className="ui-panel space-y-6">
          <SubmissionIdentity />
          {verification?.status === 'REJECTED' && (
            <div className="ui-callout ui-callout-danger" role="status">
              <h3>인증 사진을 다시 확인해 주세요</h3>
              <p>반려 사유: {verification.reject_reason}</p>
              <p>안내된 사유를 확인하고 사진을 다시 제출해 주세요.</p>
            </div>
          )}
          <div><h2>인증 사진</h2><p className="ui-description">오늘 날짜를 적은 메모와 함께 찍은 사진을 올려 주세요.</p></div>
          {previewUrl ? (
            <div className="relative">
              <Image unoptimized width={800} height={450} src={previewUrl} alt="인증 사진 미리보기" className="w-full aspect-video object-cover rounded-2xl" />
              <button aria-label="선택한 사진 삭제" onClick={() => { setPhoto(null); setPreviewUrl(null); }} className="mission-photo-remove">×</button>
            </div>
          ) : (
            <label className="mission-upload">
              <ServiceIcon name="article" /><strong>인증 사진 선택</strong><span>사진을 눌러 업로드해 주세요.</span>
              <input aria-label="인증 사진 선택" type="file" accept="image/*" onChange={handleFileChange} className="sr-only" />
            </label>
          )}
          <button onClick={handleSubmit} disabled={!photo || isLoading} className="ui-button ui-button-primary w-full">
            {isLoading ? '인증 제출 중...' : (verification?.status === 'REJECTED' ? '수정 후 다시 인증하기' : '미션 인증 제출하기')}
          </button>
        </section>
      )}
    </main>
  );
}
