"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
        alert("관리자 권한이 없거나 데이터를 불러오지 못했습니다.");
        router.push("/");
      }
    } catch (err) {
      console.error("대시보드 데이터 불러오기 실패:", err);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.push("/login");
      return;
    }
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      
      // 🌟 [버그 수정] ID 1번 고정이 아닌, 이메일 기준으로 관리자 검증
      if (payload.email !== "admin@test.com") {
        alert("관리자만 접근 가능한 페이지입니다.");
        router.push("/");
        return;
      }
      
      fetchAdminData(token);
    } catch (e) {
      router.push("/");
    }
  }, [fetchAdminData, router]);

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
      alert(`성공적으로 ${actionText} 처리되었습니다.`);
      fetchAdminData(token!); 
    } else {
      alert("신고 처리에 실패했습니다.");
    }
  };

  if (loading) return <div className="min-h-screen p-8 text-center text-gray-500">대시보드 구성 중...</div>;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 pb-12">
      <main className="max-w-5xl mx-auto p-4 mt-6 space-y-8">
        
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-3">
            <span className="text-3xl">👑</span>
            <h1 className="text-2xl font-extrabold text-gray-900">관리자 통합 대시보드</h1>
          </div>
          <span className="text-sm font-semibold text-blue-600 bg-blue-50 px-3 py-1 rounded-full">
            시스템 정상 운용 중
          </span>
        </div>

        {/* 🌟 [추가] 관리자 퀵 메뉴 (데일리 미션 심사 바로가기) */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link href="/admin/missions" className="bg-green-50 hover:bg-green-100 border border-green-200 p-6 rounded-xl shadow-sm transition flex justify-between items-center group">
            <div>
              <h2 className="text-lg font-bold text-green-800 mb-1">🎯 데일리 미션 심사</h2>
              <p className="text-sm text-green-600">유저들이 올린 인증 사진을 검토하고 포인트를 지급하세요.</p>
            </div>
            <span className="text-green-500 text-2xl group-hover:translate-x-1 transition-transform">→</span>
          </Link>
          
          {/* 공간을 맞추기 위한 향후 확장용 카드 (상점 관리 등) */}
          <Link href="/shop" className="bg-blue-50 hover:bg-blue-100 border border-blue-200 p-6 rounded-xl shadow-sm transition flex justify-between items-center group">
            <div>
              <h2 className="text-lg font-bold text-blue-800 mb-1">🎁 포인트 상점 관리</h2>
              <p className="text-sm text-blue-600">등록된 상품을 확인하고 교환 내역을 관리하세요.</p>
            </div>
            <span className="text-blue-500 text-2xl group-hover:translate-x-1 transition-transform">→</span>
          </Link>
        </section>

        {/* 1. 시스템 현황 통계 */}
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            📊 지역 커뮤니티 현황
          </h2>
          {stats && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-100 flex flex-col items-center justify-center">
                <span className="text-sm text-gray-500 mb-1">총 게시글</span>
                <span className="text-2xl font-black text-gray-800">{stats.total_posts}</span>
              </div>
              <div className="bg-blue-50 p-5 rounded-xl shadow-sm border border-blue-100 flex flex-col items-center justify-center">
                <span className="text-sm text-blue-600 mb-1 font-semibold">총 생활 의견</span>
                <span className="text-2xl font-black text-blue-700">{stats.total_issues}</span>
              </div>
              <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-100 flex flex-col items-center justify-center">
                <span className="text-sm text-gray-500 mb-1">👀 검토 중</span>
                <span className="text-2xl font-bold text-gray-700">{stats.review}</span>
              </div>
              <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-100 flex flex-col items-center justify-center">
                <span className="text-sm text-gray-500 mb-1">🏃 참여 중</span>
                <span className="text-2xl font-bold text-blue-500">{stats.participating}</span>
              </div>
              <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-100 flex flex-col items-center justify-center">
                <span className="text-sm text-gray-500 mb-1">✅ 해결됨</span>
                <span className="text-2xl font-bold text-green-500">{stats.resolved}</span>
              </div>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          
          {/* 2. 최근 등록된 생활 의견 */}
          <section className="bg-white rounded-xl shadow-sm border p-6 flex flex-col h-[400px]">
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                💡 최근 접수된 생활 의견
              </h2>
              <Link href="/posts" className="text-sm text-blue-600 hover:underline">전체 보기 →</Link>
            </div>
            
            <div className="overflow-y-auto pr-2 space-y-3 flex-1">
              {recentIssues.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-8">등록된 의견이 없습니다.</p>
              ) : (
                recentIssues.map((issue) => (
                  <Link key={issue.id} href={`/posts/${issue.id}`} target="_blank" className="flex justify-between items-center p-3 rounded-lg border hover:bg-gray-50 transition">
                    <div className="flex-1 min-w-0 pr-4">
                      <h3 className="text-sm font-bold text-gray-900 truncate mb-1">{issue.title}</h3>
                      <p className="text-xs text-gray-400">{new Date(issue.created_at + 'Z').toLocaleString('ko-KR')}</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded flex-shrink-0 ${
                      issue.issue_status === 'RESOLVED' ? 'bg-green-100 text-green-700' : 
                      issue.issue_status === 'PARTICIPATING' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                    }`}>
                      {issue.issue_status === 'RESOLVED' ? '✅ 해결됨' : issue.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </section>

          {/* 3. 신고 접수 내역 관리 */}
          <section className="bg-white rounded-xl shadow-sm border border-red-100 p-6 flex flex-col h-[400px]">
            <div className="flex justify-between items-center mb-4 border-b border-red-100 pb-2">
              <h2 className="text-lg font-bold text-red-700 flex items-center gap-2">
                🚨 주민 신고 접수 내역
              </h2>
              <span className="text-sm font-semibold bg-red-100 text-red-600 px-3 py-1 rounded-full">
                {reports.length}건 대기 중
              </span>
            </div>

            <div className="overflow-y-auto pr-2 space-y-3 flex-1">
              {reports.length === 0 ? (
                <div className="text-sm text-gray-500 text-center py-12 flex flex-col items-center">
                  <span className="text-2xl mb-2">✨</span>
                  현재 접수된 미처리 신고 내역이 없습니다.
                </div>
              ) : (
                reports.map((r) => (
                  <div key={r.report_id} className="border border-red-200 bg-red-50/30 p-4 rounded-lg flex flex-col gap-3 transition hover:bg-red-50/60">
                    <div className="flex justify-between items-start">
                      <span className="text-[10px] font-bold px-2 py-1 rounded bg-red-500 text-white">사유: {r.reason}</span>
                      <span className="text-[10px] text-gray-400">{new Date(r.created_at).toLocaleString('ko-KR')}</span>
                    </div>
                    
                    {r.post ? (
                      <div>
                        <Link href={`/posts/${r.post.id}`} target="_blank" className="font-bold text-gray-900 hover:text-blue-600 hover:underline text-sm truncate block">
                          📌 {r.post.title}
                        </Link>
                        <div className="flex gap-2 mt-3">
                          <button
                            onClick={() => handleReportAction(r.report_id, "REJECT")}
                            className="flex-1 bg-white border border-gray-300 text-gray-600 text-xs font-semibold px-2 py-2 rounded hover:bg-gray-100 transition shadow-sm"
                          >
                            내역 반려
                          </button>
                          <button
                            onClick={() => handleReportAction(r.report_id, "RESOLVE")}
                            className="flex-1 bg-red-600 text-white text-xs font-semibold px-2 py-2 rounded hover:bg-red-700 transition shadow-sm"
                          >
                            게시글 삭제
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1">
                        <p className="text-xs text-gray-500 italic bg-gray-100 p-2 rounded mb-2">이미 삭제 조치된 게시글입니다.</p>
                        <button
                          onClick={() => handleReportAction(r.report_id, "RESOLVE")}
                          className="w-full bg-gray-800 text-white text-xs font-semibold px-4 py-2 rounded hover:bg-gray-900 transition shadow-sm"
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