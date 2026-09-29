"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
  
  const [reports, setReports] = useState<Report[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentIssues, setRecentIssues] = useState<RecentIssue[]>([]);
  const [loading, setLoading] = useState(true);

  const { showToast } = useToast();

  const fetchAdminData = useCallback(async (token: string) => {
    try {
      const [reportRes, statsRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/admin/reports`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/admin/stats`, { headers: { Authorization: `Bearer ${token}` } })
      ]);

      if (reportRes.ok && statsRes.ok) {
        setReports(await reportRes.json());
        const statsData = await statsRes.json();
        setStats(statsData.stats);
        setRecentIssues(statsData.recent_issues);
      } else {
        showToast("관리자 권한이 없거나 데이터를 불러오지 못했습니다.", "error");
        router.push("/");
      }
    } catch (err) {
      console.error("대시보드 데이터 불러오기 실패:", err);
    } finally {
      setLoading(false);
    }
  }, [router, showToast]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.push("/login");
      return;
    }
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      
      if (payload.email !== "admin@test.com") {
        showToast("관리자만 접근 가능한 페이지입니다.", "error");
        router.push("/");
        return;
      }
      
      fetchAdminData(token);
    } catch (e) {
      router.push("/");
    }
  }, [fetchAdminData, router, showToast]);

  const handleReportAction = async (reportId: number, action: "REJECT" | "RESOLVE") => {
    const actionText = action === "REJECT" ? "반려" : "게시글 삭제 및 승인";
    if (!confirm(`이 신고 내역을 '${actionText}' 처리하시겠습니까?`)) return;
    
    let adminMemo = "";
    if (action === "REJECT") {
      const memo = prompt("신고 반려 사유를 간략히 입력해주세요 (선택):", "문제가 없는 게시글로 확인됨");
      if (memo === null) return;
      adminMemo = memo;
    } else {
      const memo = prompt("게시글 삭제 사유를 간략히 입력해주세요 (선택):", "운영원칙 위반에 따른 강제 삭제");
      if (memo === null) return;
      adminMemo = memo;
    }
    
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/admin/reports/${reportId}?action=${action}&admin_memo=${encodeURIComponent(adminMemo)}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok) {
      showToast(`성공적으로 ${actionText} 처리되었습니다.`, "success");
      fetchAdminData(token!); 
    } else {
      showToast("신고 처리에 실패했습니다.", "error");
    }
  };

  if (loading) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-red-600 mb-4"></div>
      <p className="text-gray-500 font-bold">대시보드 구성 중...</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-gray-800 pb-24 font-sans">
      <main className="max-w-[1000px] mx-auto p-4 sm:p-6 mt-6 space-y-8">
        
        {/* 1. 화려해진 관리자 전용 배너 */}
        <section className="relative overflow-hidden bg-gradient-to-r from-red-600 via-rose-500 to-orange-500 rounded-3xl p-8 sm:p-10 text-white shadow-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div className="z-10">
            <div className="flex items-center gap-3 mb-2">
              <span className="text-4xl">👑</span>
              <h1 className="text-3xl font-black tracking-tight">관리자 통합 대시보드</h1>
            </div>
            <p className="text-sm font-medium text-red-100 opacity-90 ml-1">우리동네 ON 서비스 현황 및 주민 신고 내용을 관리합니다.</p>
          </div>
          <div className="z-10 bg-white/20 backdrop-blur-md border border-white/30 px-5 py-2.5 rounded-xl shadow-sm">
            <span className="text-sm font-bold text-white flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-300 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-400"></span>
              </span>
              시스템 정상 운용 중
            </span>
          </div>

          <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="absolute right-40 -top-10 w-32 h-32 bg-yellow-300/20 rounded-full blur-xl pointer-events-none"></div>
        </section>

        {/* 2. 관리자 퀵 메뉴 (입체적인 카드형 UI 적용) */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Link href="/admin/missions" className="bg-white p-7 rounded-3xl border border-green-100 shadow-sm hover:shadow-md hover:border-green-300 hover:-translate-y-1 transition-all group flex justify-between items-center relative overflow-hidden">
            <div className="absolute top-0 right-0 w-20 h-20 bg-green-50 rounded-bl-full -z-10 group-hover:scale-150 transition-transform"></div>
            <div>
              <h2 className="text-lg font-black text-green-800 mb-1 flex items-center gap-2">
                <span className="text-2xl drop-shadow-sm group-hover:scale-110 transition-transform">🎯</span> 데일리 미션 심사
              </h2>
              <p className="text-sm font-medium text-gray-500 ml-1">유저 인증 사진 검토 및 포인트 지급</p>
            </div>
            <span className="text-green-500 text-xl font-bold bg-green-50 w-10 h-10 flex items-center justify-center rounded-full group-hover:bg-green-500 group-hover:text-white transition-colors">➔</span>
          </Link>
          
          <Link href="/shop" className="bg-white p-7 rounded-3xl border border-blue-100 shadow-sm hover:shadow-md hover:border-blue-300 hover:-translate-y-1 transition-all group flex justify-between items-center relative overflow-hidden">
            <div className="absolute top-0 right-0 w-20 h-20 bg-blue-50 rounded-bl-full -z-10 group-hover:scale-150 transition-transform"></div>
            <div>
              <h2 className="text-lg font-black text-blue-800 mb-1 flex items-center gap-2">
                <span className="text-2xl drop-shadow-sm group-hover:scale-110 transition-transform">🎁</span> 상점 재고 관리
              </h2>
              <p className="text-sm font-medium text-gray-500 ml-1">등록 상품 확인 및 교환 내역 관리</p>
            </div>
            <span className="text-blue-500 text-xl font-bold bg-blue-50 w-10 h-10 flex items-center justify-center rounded-full group-hover:bg-blue-500 group-hover:text-white transition-colors">➔</span>
          </Link>
        </section>

        {/* 3. 시스템 현황 통계 (둥글고 세련된 디자인) */}
        <section className="bg-white p-7 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
          <h2 className="text-xl font-black text-gray-900 mb-6 flex items-center gap-2">
            <span className="bg-gray-100 p-2 rounded-xl text-lg">📊</span> 지역 커뮤니티 현황
          </h2>
          {stats && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-gray-500 mb-2">총 게시글</span>
                <span className="text-3xl font-black text-gray-800">{stats.total_posts}</span>
              </div>
              <div className="bg-blue-50 p-5 rounded-2xl border border-blue-100 flex flex-col items-center justify-center shadow-sm relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-blue-400"></div>
                <span className="text-xs font-bold text-blue-600 mb-2">총 생활 의견</span>
                <span className="text-3xl font-black text-blue-700">{stats.total_issues}</span>
              </div>
              <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-gray-500 mb-2">👀 검토 중</span>
                <span className="text-3xl font-black text-gray-700">{stats.review}</span>
              </div>
              <div className="bg-blue-50/50 p-5 rounded-2xl border border-blue-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-blue-500 mb-2">🏃 참여 중</span>
                <span className="text-3xl font-black text-blue-600">{stats.participating}</span>
              </div>
              <div className="bg-green-50 p-5 rounded-2xl border border-green-100 flex flex-col items-center justify-center shadow-sm">
                <span className="text-xs font-bold text-green-600 mb-2">✅ 해결됨</span>
                <span className="text-3xl font-black text-green-500">{stats.resolved}</span>
              </div>
            </div>
          )}
        </section>

        {/* 4. 이슈 및 신고 내역 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          
          {/* 최근 등록된 생활 의견 */}
          <section className="bg-white p-7 sm:p-8 rounded-3xl border border-gray-100 shadow-sm flex flex-col h-[450px]">
            <div className="flex justify-between items-center mb-6 border-b border-gray-100 pb-4">
              <h2 className="text-xl font-black text-gray-900 flex items-center gap-2">
                <span className="bg-yellow-100 text-yellow-600 p-2 rounded-xl text-lg">💡</span> 최근 접수된 생활 의견
              </h2>
              <Link href="/posts" className="text-sm font-bold text-gray-400 hover:text-blue-600 transition-colors">전체 보기</Link>
            </div>
            
            <div className="overflow-y-auto pr-2 space-y-3 flex-1 scrollbar-hide">
              {recentIssues.length === 0 ? (
                <div className="text-center py-12 flex flex-col items-center opacity-60">
                  <span className="text-4xl mb-2">📭</span>
                  <p className="text-sm font-bold text-gray-500">등록된 의견이 없습니다.</p>
                </div>
              ) : (
                recentIssues.map((issue) => (
                  // 🌟 404 에러 방지 (?id= 라우팅 적용)
                  <Link key={issue.id} href={`/posts/detail?id=${issue.id}`} target="_blank" className="flex flex-col p-4 rounded-2xl border border-gray-100 hover:border-blue-300 hover:shadow-md transition-all group bg-gray-50 hover:bg-white">
                    <div className="flex justify-between items-center mb-2">
                      <span className={`text-[10px] font-black px-2.5 py-1 rounded-md shadow-sm flex-shrink-0 ${
                        issue.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : 
                        issue.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'
                      }`}>
                        {issue.issue_status === 'RESOLVED' ? '해결완료' : issue.issue_status === 'PARTICIPATING' ? '참여 중' : '검토 중'}
                      </span>
                      <span className="text-[11px] font-bold text-gray-400">{new Date(issue.created_at + 'Z').toLocaleString('ko-KR')}</span>
                    </div>
                    <h3 className="text-sm font-bold text-gray-800 truncate group-hover:text-blue-600 transition-colors">{issue.title}</h3>
                  </Link>
                ))
              )}
            </div>
          </section>

          {/* 신고 접수 내역 관리 */}
          <section className="bg-white p-7 sm:p-8 rounded-3xl border border-red-100 shadow-sm flex flex-col h-[450px] relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-red-500"></div>
            <div className="flex justify-between items-center mb-6 border-b border-red-50 pb-4">
              <h2 className="text-xl font-black text-red-700 flex items-center gap-2">
                <span className="bg-red-100 p-2 rounded-xl text-lg">🚨</span> 주민 신고 접수 내역
              </h2>
              <span className="text-xs font-black bg-red-600 text-white px-3 py-1.5 rounded-lg shadow-sm">
                {reports.length}건 대기 중
              </span>
            </div>

            <div className="overflow-y-auto pr-2 space-y-4 flex-1 scrollbar-hide">
              {reports.length === 0 ? (
                <div className="text-center py-16 flex flex-col items-center opacity-60">
                  <span className="text-4xl mb-3">✨</span>
                  <p className="text-sm font-bold text-gray-500">현재 접수된 미처리 신고 내역이 없습니다.</p>
                </div>
              ) : (
                reports.map((r) => (
                  <div key={r.report_id} className="border border-red-100 bg-red-50/50 p-5 rounded-2xl flex flex-col gap-3 transition hover:bg-red-50 hover:shadow-sm">
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] font-black px-2.5 py-1 rounded-md bg-red-500 text-white shadow-sm">사유: {r.reason}</span>
                      <span className="text-[11px] font-bold text-gray-400">{new Date(r.created_at).toLocaleString('ko-KR')}</span>
                    </div>
                    
                    {r.post ? (
                      <div className="bg-white p-3 rounded-xl border border-red-50 mt-1">
                        {/* 🌟 404 에러 방지 (?id= 라우팅 적용) */}
                        <Link href={`/posts/detail?id=${r.post.id}`} target="_blank" className="font-extrabold text-gray-800 hover:text-blue-600 transition-colors text-sm truncate block mb-3 flex items-center gap-1.5">
                          <span>📌</span> {r.post.title}
                        </Link>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleReportAction(r.report_id, "REJECT")}
                            className="flex-1 bg-white border-2 border-gray-200 text-gray-600 text-xs font-bold px-3 py-2.5 rounded-xl hover:bg-gray-100 hover:text-gray-800 transition shadow-sm"
                          >
                            내역 반려
                          </button>
                          <button
                            onClick={() => handleReportAction(r.report_id, "RESOLVE")}
                            className="flex-1 bg-red-600 text-white text-xs font-bold px-3 py-2.5 rounded-xl hover:bg-red-700 transition shadow-sm"
                          >
                            게시글 삭제 (승인)
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1">
                        <p className="text-xs font-medium text-gray-500 bg-gray-100 p-3 rounded-xl mb-2 text-center">이미 삭제 조치된 게시글입니다.</p>
                        <button
                          onClick={() => handleReportAction(r.report_id, "RESOLVE")}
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
      </main>
    </div>
  );
}