"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// 1. 🛠️ 에러 해결: 백엔드에서 받아오는 데이터에 맞게 content와 user_id 추가
interface Post {
  id: number;
  title: string;
  content: string; 
  user_id: number; 
  created_at: string;
  post_type: string;
  issue_status: string | null;
  is_notice: boolean;
}

interface Volunteer {
  id: number;
  title: string;
  capacity: number;
  reward_point: number;
}

export default function HomePage() {
  const [recentNews, setRecentNews] = useState<any[]>([]);
  const [hotIssues, setHotIssues] = useState<Post[]>([]);
  const [regionName, setRegionName] = useState("용인시");
  const [recentPosts, setRecentPosts] = useState<Post[]>([]);
  const [recentIssues, setRecentIssues] = useState<Post[]>([]); 
  const [recentVolunteers, setRecentVolunteers] = useState<Volunteer[]>([]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    let regionIdParam = "";

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/news?query=${regionName} 뉴스`)
      .then((res) => res.json())
      .then((data) => setRecentNews(data))
      .catch((err) => console.error("뉴스 불러오기 실패:", err));

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/hot`)
      .then((res) => res.json())
      .then((data) => setHotIssues(data))
      .catch((err) => console.error("핫 이슈 불러오기 실패:", err));

    if (token) {
      try {
        const payload = JSON.parse(atob(token.split(".")[1]));
        regionIdParam = `?region_id=${payload.region_id}`;
        setRegionName("기흥구");
      } catch (e) {
        console.error("토큰 파싱 실패:", e);
      }
    }

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts${regionIdParam}`)
      .then((res) => res.json())
      .then((data: any) => { // 👈 타입 에러 방지를 위해 any로 임시 변경 (또는 { items: Post[] }로 지정)
        const posts = data.items || []; // 👈 data 안의 items 배열을 꺼냅니다!
        const generalPosts = posts.filter((p: any) => p.post_type !== 'ISSUE').slice(0, 3);
        const issuePosts = posts.filter((post: any) => post.post_type === 'ISSUE');
        setRecentPosts(generalPosts);
        setRecentIssues(issuePosts);
      })
      .catch((err) => console.error("게시글 불러오기 실패:", err));

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers${regionIdParam}`)
      .then((res) => res.json())
      .then((data) => setRecentVolunteers(data.items ? data.items.slice(0, 3) : []))
      .catch((err) => console.error("참여활동 불러오기 실패:", err));
  }, [regionName]);

  return (
    <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* 지역 제목 */}
      <div className="flex items-center gap-2">
        <span className="text-2xl">📍</span>
        <h2 className="text-3xl font-extrabold text-gray-900">
          {regionName}
          <span className="text-blue-600 font-semibold text-2xl ml-2">오늘의 우리동네</span>
        </h2>
      </div>

      {/* 🌟 데일리 미션 바로가기 배너 추가 */}
      <div className="bg-green-50 border border-green-100 rounded-2xl p-5 flex items-center justify-between shadow-sm">
        <div>
          <h2 className="text-green-800 font-bold text-lg flex items-center gap-1">
            오늘의 미션 🎯
          </h2>
          <p className="text-green-600 text-sm mt-1">인증하고 포인트를 받아보세요!</p>
        </div>
        <Link 
          href="/missions" 
          className="bg-green-500 hover:bg-green-600 text-white text-sm font-bold py-2 px-4 rounded-xl transition-colors whitespace-nowrap"
        >
          참여하기
        </Link>
      </div>

      {/* 오늘의 용인 */}
      <section className="bg-white rounded-xl shadow-sm border p-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold">📰 오늘의 용인</h3>
          <span className="text-sm text-gray-400">최신 소식</span>
        </div>
        <ul className="space-y-3">
       {recentNews.length > 0 ? (
         recentNews.map((news) => (
           <li key={news.id} className="flex gap-4 items-center text-gray-700 hover:text-blue-600 transition">
             <span className="text-sm font-semibold text-blue-500 bg-blue-50 px-2 py-1 rounded">{regionName}</span>
             <a href={news.link} target="_blank" rel="noopener noreferrer" className="flex-1 truncate hover:underline">
               {news.title}
             </a>
             <span className="text-xs text-gray-400 whitespace-nowrap">{news.date}</span>
           </li>
         ))
       ) : (
         <p className="text-sm text-gray-500 text-center py-4">최신 뉴스를 불러오는 중입니다...</p>
       )}
     </ul>
      </section>

      {/* 🔥 뜨거운 지역 이슈 하이라이트 섹션 */}
        <section className="bg-red-50 p-6 rounded-xl border border-red-100 shadow-sm mb-8">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-red-700">🔥 지금 우리 동네 핫 이슈</h2>
            <Link href="/posts" className="text-sm font-semibold text-red-600 hover:underline">
              의견 더 보기 →
            </Link>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {hotIssues.length > 0 ? (
              hotIssues.map((issue) => (
                <Link href={`/posts/${issue.id}`} key={issue.id} className="bg-white p-4 rounded-lg shadow-sm border hover:border-red-300 transition block">
                  <div className="flex justify-between items-start mb-2">
                    {/* 🌟 핫 이슈에 배지 추가 */}
                    <div className="flex gap-1 items-center flex-wrap">
                      {issue.is_notice && <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200">📢 공지</span>}
                      {issue.user_id === 1 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-800 text-white">👑 관리자</span>}
                      <span className="text-xs font-bold px-2 py-1 rounded bg-gray-100 text-gray-700">
                        {issue.issue_status === 'RESOLVED' ? '✅ 해결됨' : issue.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}
                      </span>
                    </div>
                  </div>
                  <h3 className="font-bold text-gray-900 line-clamp-1 mb-1">{issue.title}</h3>
                  <p className="text-xs text-gray-500 line-clamp-2">{issue.content}</p>
                </Link>
              ))
            ) : (
              <p className="text-sm text-gray-500 col-span-3 text-center py-4">현재 등록된 지역 이슈가 없습니다.</p>
            )}
          </div>
        </section>

      {/* 게시판 + 참여활동 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white rounded-xl shadow-sm border p-6 flex flex-col">
          <div className="flex justify-between items-center mb-4 border-b pb-2">
            <h3 className="text-lg font-bold">🏘 우리동네 이야기</h3>
            <Link href="/posts" className="text-sm text-gray-500 hover:text-gray-800">더보기 →</Link>
          </div>
          <div className="flex-1 space-y-4">
            {recentPosts.length > 0 ? (
              recentPosts.map((post) => (
                <Link key={post.id} href={`/posts/${post.id}`} className="block border border-gray-100 p-4 rounded-lg hover:bg-gray-50 transition">
                  {/* 🌟 동네 이야기 배지 추가 */}
                  <div className="flex items-center gap-2 mb-1">
                    {post.is_notice && <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200 flex-shrink-0">📢 공지</span>}
                    {post.user_id === 1 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-800 text-white flex-shrink-0">👑 관리자</span>}
                    <h4 className="font-semibold text-gray-900 truncate">{post.title}</h4>
                  </div>
                  <p className="text-xs text-gray-400">{new Date(post.created_at + "Z").toLocaleDateString("ko-KR")}</p>
                </Link>
              ))
            ) : (
              <p className="text-sm text-gray-500 text-center py-8">아직 올라온 소식이 없습니다.</p>
            )}
          </div>
        </section>

        <section className="bg-white rounded-xl shadow-sm border p-6 flex flex-col">
          <div className="flex justify-between items-center mb-4 border-b pb-2">
            <h3 className="text-lg font-bold">🙋 이번 주 참여활동</h3>
            <Link href="/volunteers" className="text-sm text-gray-500 hover:text-gray-800">더보기 →</Link>
          </div>
          <div className="flex-1 space-y-4">
            {recentVolunteers.length > 0 ? (
              recentVolunteers.map((vol) => (
                <div key={vol.id} className="flex justify-between items-center border border-gray-100 p-4 rounded-lg hover:bg-gray-50 transition">
                  <div>
                    <h4 className="font-semibold text-gray-900 truncate mb-1">{vol.title}</h4>
                    <p className="text-xs text-gray-500">모집인원: {vol.capacity}명 · <span className="text-blue-500 font-semibold">{vol.reward_point}P</span></p>
                  </div>
                  <Link href="/volunteers" className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded hover:bg-blue-700">참여</Link>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500 text-center py-8">모집 중인 활동이 없습니다.</p>
            )}
          </div>
        </section>
      </div>

      {/* 4. 주요 이슈 (실제 DB 데이터 연동) */}
      <section className="bg-blue-50 rounded-xl shadow-sm border border-blue-100 p-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold text-gray-900">🔥 우리동네 주요 생활 의견</h3>
          <Link href="/posts" className="text-sm text-gray-500 hover:text-gray-800">전체보기 →</Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {recentIssues.length > 0 ? (
            recentIssues.map((issue) => (
              <Link href={`/posts/${issue.id}`} key={issue.id} className="bg-white p-4 rounded-lg shadow-sm border border-gray-100 hover:border-blue-300 transition block">
                {/* 🌟 주요 생활 의견 배지 추가 */}
                <div className="flex items-center gap-2 mb-2">
                  {issue.is_notice && <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200 flex-shrink-0">📢 공지</span>}
                  {issue.user_id === 1 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-800 text-white flex-shrink-0">👑 관리자</span>}
                  <h4 className="font-bold text-gray-900 truncate">{issue.title}</h4>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-xs text-gray-500">{new Date(issue.created_at + 'Z').toLocaleDateString()}</span>
                  <span className="text-blue-600 font-semibold bg-blue-50 px-2 py-0.5 rounded">
                    {issue.issue_status === 'RESOLVED' ? '✅ 해결됨' : issue.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}
                  </span>
                </div>
              </Link>
            ))
          ) : (
             <p className="text-sm text-gray-500 col-span-2 text-center py-4">아직 등록된 생활 의견이 없습니다.</p>
          )}
        </div>
      </section>
    </main>
  );
}