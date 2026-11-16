"use client";
import ActionButton from "@/app/components/ActionButton";
import AdminOperations from "../components/AdminOperations";
import { can, StaffInfo } from "../lib/permissions";


import { browserFetch as fetch } from "@/app/lib/browser-request";
import { useEffect, useState, useCallback, useRef } from "react";
import { readApiError } from "../lib/api";
import { formatApiDateTime } from "../lib/date-time";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ServiceIcon from "../components/ServiceIcon";
import ServiceTitle from "../components/ServiceTitle";
import { useToast } from '@/app/components/ToastContext';

interface Report {
  report_id: number;
  reason: string;
  created_at: string;
  status: string;
  admin_memo: string | null;
  post: {
    id: number;
    title: string;
    content: string;
  } | null;
}

interface AdminStats {
  total_posts: number;
  total_issues: number;
  review: number;
  participating: number;
  resolved: number;
}

interface RecentIssue {
  id: number;
  title: string;
  issue_status: string;
  created_at: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  
  const [staff, setStaff] = useState<StaffInfo | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentIssues, setRecentIssues] = useState<RecentIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [accessDenied, setAccessDenied] = useState(false);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const processing = useRef(false);

  const { showToast, confirmAction, requestText } = useToast();

  const fetchAdminData = useCallback((token: string) => {
    return fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }).then(async profile => {
      if (profile.status === 401 || profile.status === 403) { setAccessDenied(true); router.replace(profile.status === 401 ? "/login" : "/"); return; }
      if (!profile.ok) throw new Error("운영 권한 조회 오류");
      const me: StaffInfo = await profile.json();
      if (!me.is_admin && !me.permissions?.length) { setAccessDenied(true); router.replace("/"); return; }
      setStaff(me);
      if (can(me, "posts.moderate")) {
        const [reportRes, statsRes] = await Promise.all([
          fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/admin/reports`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }),
          fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/admin/stats`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) })
        ]);
        if ([reportRes, statsRes].some(res => res.status === 401 || res.status === 403)) {
          setAccessDenied(true); router.replace([reportRes, statsRes].some(res => res.status === 401) ? "/login" : "/"); return;
        }
        if (!reportRes.ok || !statsRes.ok) throw new Error("대시보드 조회 오류");
        const reportsData = await reportRes.json(), statsData = await statsRes.json();
        if (!Array.isArray(reportsData) || !statsData.stats || !Array.isArray(statsData.recent_issues)) throw new Error("대시보드 응답 오류");
        setReports(reportsData); setStats(statsData.stats); setRecentIssues(statsData.recent_issues);
      }
      setLoadError("");
    }).catch(() => { setLoadError("관리자 현황을 불러오지 못했습니다."); })
      .finally(() => { setLoading(false); });
  }, [router]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.replace("/login");
      return;
    }
    
    // 하드코딩된 이메일 검증 로직을 완전히 삭제하고, 
    // 백엔드 API(fetchAdminData)의 안전한 권한 검증 결과에 100% 의존합니다.
    fetchAdminData(token);
    
  }, [fetchAdminData, router, showToast]);

  const handleReportAction = async (reportId: number, action: "REJECT" | "RESOLVE") => {
    if (processing.current) return;
    processing.current = true;
    setProcessingId(reportId);
    try {
      const actionText = action === "REJECT" ? "반려" : "게시물 삭제 및 승인";
      if (!(await confirmAction(`이 신고 내역을 '${actionText}' 처리하시겠습니까?`, { title: "신고 처리", danger: action === "RESOLVE" }))) return;
    
      let adminMemo = "";
      if (action === "REJECT") {
        const memo = (await requestText("신고 반려 사유를 간략히 입력해주세요 (선택):", "문제가 없는 게시물로 확인됨"));
        if (memo === null) return;
        adminMemo = memo;
      } else {
        const memo = (await requestText("게시물 삭제 사유를 입력해 주세요.", "운영원칙 위반에 따른 강제 삭제", { title: "게시물 삭제", confirmLabel: "삭제", danger: true }));
        if (memo === null) return;
        adminMemo = memo;
      }
    
      const token = localStorage.getItem("token");
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/admin/reports/${reportId}?action=${action}&admin_memo=${encodeURIComponent(adminMemo)}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000)
      });

      if (res.ok) {
        showToast(`성공적으로 ${actionText} 처리되었습니다.`, "success");
        fetchAdminData(token!);
      } else {
        showToast(await readApiError(res, "신고 처리에 실패했습니다."), "error");
      }
    } catch {
      showToast("신고 처리 결과를 확인하지 못했습니다. 목록을 다시 확인해 주세요.", "error");
    } finally {
      processing.current = false;
      setProcessingId(null);
    }
  };

  if (accessDenied) return null;
  if (loading) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-red-600 mb-4"></div>
      <p className="text-gray-500 font-bold">대시보드 구성 중...</p>
    </div>
  );

  if (loadError) return <main className="ui-page max-w-[1000px] mx-auto p-6"><div role="alert" className="ui-callout ui-callout-danger"><p>{loadError}</p><ActionButton type="button" className="ui-button ui-button-secondary mt-3" onClick={() => fetchAdminData(localStorage.getItem("token") || "")} variant="secondary" label="다시 불러오기" /></div></main>;

  return (
    <div className="ui-page min-h-screen bg-[#F4F6F8] text-gray-800 pb-24 font-sans">
      <main className="max-w-[1000px] mx-auto p-4 sm:p-6 mt-6 space-y-8">
        
        {/* 관리자 대시보드 */}
        <section className="ui-hero">
          <div className="z-10">
            <div className="flex items-center gap-3 mb-2">

              <ServiceTitle icon="certification">관리자 통합 대시보드</ServiceTitle>
            </div>
            <p className="text-sm font-medium text-gray-500 ml-1">모여용 서비스 현황 및 주민 신고 내용을 관리합니다.</p>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="관리 메뉴">
          {([
            { href: "/admin/certifications", title: "활동 인증 심사", detail: "주최자 결과 보고서와 참여자 인증 검토", icon: "certification", allowed: can(staff, "activities.manage") },
            { href: "/admin/missions", title: "데일리 미션 심사", detail: "인증 사진 검토 및 포인트 지급", icon: "list_check", allowed: can(staff, "missions.manage") },
            { href: "/shop", title: "상점 재고 관리", detail: "등록 상품 확인 및 교환 내역 관리", icon: "market_check", allowed: can(staff, "shop.manage") },
            { href: "/admin/users", title: "회원 정보", detail: "가입 정보와 연락처, 지역·인증 상태 조회", icon: "profile", allowed: staff?.is_admin },
            { href: "/admin/support", title: "고객지원 관리", detail: "플랫폼 공지사항과 고객센터 문의 관리", icon: "note", allowed: can(staff, "support.manage") || can(staff, "notices.manage") },
          ] as const).filter(item => item.allowed).map(item => <Link key={item.href} href={item.href} className="ui-panel ui-admin-shortcut"><div><h2 className="text-lg font-bold text-[#1C2D42] mb-1 flex items-center gap-2"><ServiceIcon name={item.icon} />{item.title}</h2><p className="text-sm font-medium text-gray-500 ml-1">{item.detail}</p></div></Link>)}
        </section>

        {can(staff, "posts.moderate") && <>
        <section className="ui-panel">
          <h2 className="text-xl font-bold text-gray-900 mb-6 flex items-center gap-2">
             지역 커뮤니티 현황
          </h2>
          {stats && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-gray-500 mb-2">총 게시물</span>
                <span className="text-3xl font-bold text-gray-800">{stats.total_posts}</span>
              </div>
              <div className="bg-blue-50 p-5 rounded-2xl border border-blue-100 flex flex-col items-center justify-center shadow-sm relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-blue-400"></div>
                <span className="text-xs font-bold text-blue-600 mb-2">총 생활 의견</span>
                <span className="text-3xl font-bold text-blue-700">{stats.total_issues}</span>
              </div>
              <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-gray-500 mb-2"> 검토 중</span>
                <span className="text-3xl font-bold text-gray-700">{stats.review}</span>
              </div>
              <div className="bg-blue-50/50 p-5 rounded-2xl border border-blue-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-blue-500 mb-2"> 참여 중</span>
                <span className="text-3xl font-bold text-blue-600">{stats.participating}</span>
              </div>
              <div className="bg-green-50 p-5 rounded-2xl border border-green-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-green-600 mb-2"> 해결됨</span>
                <span className="text-3xl font-bold text-green-500">{stats.resolved}</span>
              </div>
            </div>
          )}
        </section>

        {/* 4. 이슈 및 신고 내역 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          
          {/* 최근 등록된 생활 의견 */}
          <section className="ui-panel flex flex-col h-[450px]">
            <div className="flex justify-between items-center mb-6 border-b border-gray-100 pb-4">
              <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                 최근 접수된 생활 의견
              </h2>
              <Link href="/posts" className="text-sm font-bold text-gray-400 hover:text-blue-600 transition-colors">전체 보기</Link>
            </div>
            
            <div className="overflow-y-auto pr-2 space-y-3 flex-1 scrollbar-hide">
              {recentIssues.length === 0 ? (
                <div className="text-center py-12 flex flex-col items-center opacity-60">

                  <p className="text-sm font-bold text-gray-500">등록된 의견이 없습니다.</p>
                </div>
              ) : (
                recentIssues.map((issue) => (
                  //  404 에러 방지 (?id= 라우팅 적용)
                  <Link key={issue.id} href={`/posts/detail?id=${issue.id}`} target="_blank" className="flex flex-col p-4 rounded-2xl border border-gray-100 hover:border-blue-300 hover:shadow-md transition-all group bg-gray-50 hover:bg-white">
                    <div className="flex justify-between items-center mb-2">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-md shadow-sm flex-shrink-0 ${
                        issue.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : 
                        issue.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'
                      }`}>
                        {issue.issue_status === 'RESOLVED' ? '해결완료' : issue.issue_status === 'PARTICIPATING' ? '참여 중' : '검토 중'}
                      </span>
                      <span className="text-[11px] font-bold text-gray-400">{formatApiDateTime(issue.created_at)}</span>
                    </div>
                    <h3 className="text-sm font-bold text-gray-800 truncate group-hover:text-blue-600 transition-colors">{issue.title}</h3>
                  </Link>
                ))
              )}
            </div>
          </section>

          {/* 신고 접수 내역 관리 */}
          <section className="ui-panel flex flex-col h-[450px] relative overflow-hidden">
              <div className="flex justify-between items-center mb-6 border-b border-red-50 pb-4">
              <h2 className="text-xl font-bold text-red-700 flex items-center gap-2">
                 주민 신고 접수 내역
              </h2>
              <span className="text-xs font-bold bg-red-600 text-white px-3 py-1.5 rounded-lg shadow-sm">
                {reports.length}건 대기 중
              </span>
            </div>

            <div className="overflow-y-auto pr-2 space-y-4 flex-1 scrollbar-hide">
              {reports.length === 0 ? (
                <div className="text-center py-16 flex flex-col items-center opacity-60">

                  <p className="text-sm font-bold text-gray-500">현재 접수된 미처리 신고 내역이 없습니다.</p>
                </div>
              ) : (
                reports.map((r) => (
                  <div key={r.report_id} className="border border-red-100 bg-red-50/50 p-5 rounded-2xl flex flex-col gap-3 transition hover:bg-red-50 hover:shadow-sm">
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-red-500 text-white shadow-sm">사유: {r.reason}</span>
                      <span className="text-[11px] font-bold text-gray-400">{new Date(r.created_at).toLocaleString('ko-KR')}</span>
                    </div>
                    
                    {r.post ? (
                      <div className="bg-white p-3 rounded-xl border border-red-50 mt-1">
                        {/*  404 에러 방지 (?id= 라우팅 적용) */}
                        <Link href={`/posts/detail?id=${r.post.id}`} target="_blank" className="font-semibold text-gray-800 hover:text-blue-600 transition-colors text-sm truncate block mb-3 flex items-center gap-1.5">
                           {r.post.title}
                        </Link>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleReportAction(r.report_id, "REJECT")} disabled={processingId !== null}
                            className="flex-1 bg-white border-2 border-gray-200 text-gray-600 text-xs font-bold px-3 py-2.5 rounded-xl hover:bg-gray-100 hover:text-gray-800 transition shadow-sm"
                          >
                            내역 반려
                          </button>
                          <button
                            onClick={() => handleReportAction(r.report_id, "RESOLVE")} disabled={processingId !== null}
                            className="flex-1 bg-red-600 text-white text-xs font-bold px-3 py-2.5 rounded-xl hover:bg-red-700 transition shadow-sm"
                          >
                            게시물 삭제 (승인)
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1">
                        <p className="text-xs font-medium text-gray-500 bg-gray-100 p-3 rounded-xl mb-2 text-center">이미 삭제 조치된 게시물입니다.</p>
                        <button
                          onClick={() => handleReportAction(r.report_id, "RESOLVE")} disabled={processingId !== null}
                          className="w-full bg-gray-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-gray-900 transition shadow-sm"
                        >
                          신고함에서 지우기
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

        </div>
        </>}
        {staff && <AdminOperations user={staff} />}
      </main>
    </div>
  );
}
