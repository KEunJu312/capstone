"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function AdminDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAdminStats = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        alert("관리자 로그인이 필요합니다.");
        router.push("/");
        return;
      }

      try {
        const res = await fetch("http://127.0.0.1:8000/posts/admin/stats", {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (!res.ok) throw new Error("권한이 없습니다.");
        const result = await res.json();
        setData(result);
      } catch (err) {
        alert("관리자만 접근할 수 있는 페이지입니다.");
        router.push("/");
      } finally {
        setLoading(false);
      }
    };

    fetchAdminStats();
  }, [router]);

  if (loading) return <div className="text-center py-20 text-gray-500">데이터를 불러오는 중...</div>;
  if (!data) return null;

  return (
    <main className="max-w-4xl mx-auto p-4 mt-8 space-y-8">
      <div className="border-b pb-4">
        <h1 className="text-2xl font-bold text-gray-900">우리동네 ON 관리자 대시보드</h1>
        <p className="text-sm text-gray-500 mt-1">플랫폼 내 소통 및 지역 이슈 현황을 한눈에 파악합니다.</p>
      </div>

      {/* 통계 요약 섹션 */}
      <section className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border shadow-sm text-center">
          <p className="text-sm text-gray-500 font-semibold mb-1">전체 게시글</p>
          <p className="text-2xl font-bold text-gray-800">{data.stats.total_posts}</p>
        </div>
        <div className="bg-red-50 p-4 rounded-xl border border-red-100 shadow-sm text-center">
          <p className="text-sm text-red-600 font-semibold mb-1">총 생활 의견</p>
          <p className="text-2xl font-bold text-red-700">{data.stats.total_issues}</p>
        </div>
        <div className="bg-gray-50 p-4 rounded-xl border shadow-sm text-center">
          <p className="text-sm text-gray-600 font-semibold mb-1">검토 중 👀</p>
          <p className="text-2xl font-bold text-gray-800">{data.stats.review}</p>
        </div>
        <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 shadow-sm text-center">
          <p className="text-sm text-blue-600 font-semibold mb-1">참여 중 🏃</p>
          <p className="text-2xl font-bold text-blue-700">{data.stats.participating}</p>
        </div>
        <div className="bg-green-50 p-4 rounded-xl border border-green-100 shadow-sm text-center">
          <p className="text-sm text-green-600 font-semibold mb-1">해결됨 ✅</p>
          <p className="text-2xl font-bold text-green-700">{data.stats.resolved}</p>
        </div>
      </section>

      {/* 최근 생활 의견 섹션 */}
      <section className="bg-white rounded-xl border shadow-sm overflow-hidden">
        <div className="bg-gray-50 px-6 py-4 border-b">
          <h2 className="font-bold text-gray-800">최근 접수된 생활 의견</h2>
        </div>
        <div className="divide-y">
          {data.recent_issues.map((issue: any) => (
            <div key={issue.id} className="p-6 flex justify-between items-center hover:bg-gray-50 transition">
              <div>
                <Link href={`/posts/${issue.id}`} className="font-semibold text-gray-900 hover:text-blue-600 hover:underline">
                  {issue.title}
                </Link>
                <div className="text-sm text-gray-500 mt-1 flex gap-3">
                  <span>작성일: {new Date(issue.created_at + 'Z').toLocaleDateString()}</span>
                  {issue.admin_memo && (
                    <span className="text-blue-500 font-medium">📝 메모 있음</span>
                  )}
                </div>
              </div>
              <span className={`text-xs font-bold px-3 py-1.5 rounded-full ${
                issue.issue_status === 'RESOLVED' ? 'bg-green-100 text-green-700' : 
                issue.issue_status === 'PARTICIPATING' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
              }`}>
                {issue.issue_status === 'RESOLVED' ? '✅ 해결됨' : issue.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}
              </span>
            </div>
          ))}
          {data.recent_issues.length === 0 && (
            <div className="p-8 text-center text-gray-500">등록된 이슈가 없습니다.</div>
          )}
        </div>
      </section>
    </main>
  );
}