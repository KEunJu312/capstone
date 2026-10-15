"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import HomeMissionWidget from './components/HomeMissionWidget'; 
import CommunityDragon from "./components/CommunityDragon";

interface Post {
  id: number;
  title: string;
  content: string;
  created_at: string;
  post_type: string;
  issue_status: string | null;
  is_notice?: boolean;
  author_is_admin?: boolean;
}

interface Volunteer {
  id: number;
  title: string;
  capacity: number;
  reward_point: number;
}

interface NewsItem {
  id: number;
  title: string;
  link: string;
  date: string;
}

interface Region {
  id: number;
  name: string;
}

function getRegionIdFromToken(token: string): number | null {
  try {
    const payloadPart = token.split(".")[1];
    if (!payloadPart) return null;

    const base64Payload = payloadPart
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(payloadPart.length / 4) * 4, "=");
    const payload = JSON.parse(atob(base64Payload)) as { region_id?: unknown };

    return typeof payload.region_id === "number" && Number.isInteger(payload.region_id)
      ? payload.region_id
      : null;
  } catch (error) {
    console.error("토큰 파싱 실패:", error);
    return null;
  }
}

function getItems<T>(response: unknown): T[] {
  if (typeof response !== "object" || response === null || !("items" in response)) {
    return [];
  }

  return Array.isArray(response.items) ? response.items as T[] : [];
}

export default function HomePage() {
  const [recentNews, setRecentNews] = useState<NewsItem[]>([]);
  const [hotIssues, setHotIssues] = useState<Post[]>([]);
  const [regionName, setRegionName] = useState("용인시");
  const [recentPosts, setRecentPosts] = useState<Post[]>([]);
  const [recentIssues, setRecentIssues] = useState<Post[]>([]); 
  const [recentVolunteers, setRecentVolunteers] = useState<Volunteer[]>([]);

  useEffect(() => {
    let isActive = true;

    const fetchJson = async <T,>(url: string): Promise<T> => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`요청 실패 (${response.status}): ${url}`);
      }
      return response.json() as Promise<T>;
    };

    const loadHomeData = async () => {
      const token = localStorage.getItem("token");
      const regionId = token ? getRegionIdFromToken(token) : null;
      let selectedRegionName = "용인시";

      if (regionId !== null) {
        try {
          const regions = await fetchJson<Region[]>(
            `${process.env.NEXT_PUBLIC_API_URL}/regions`,
          );
          const selectedRegion = Array.isArray(regions)
            ? regions.find((region) => region.id === regionId)
            : undefined;
          if (selectedRegion) selectedRegionName = selectedRegion.name;
        } catch (error) {
          console.error("지역 정보 불러오기 실패:", error);
        }
      }

      if (!isActive) return;
      setRegionName(selectedRegionName);

      const regionQuery = regionId === null ? "" : `?region_id=${regionId}`;
      const requests = [
        fetchJson<unknown>(
          `${process.env.NEXT_PUBLIC_API_URL}/news?query=${encodeURIComponent(`${selectedRegionName} 뉴스`)}`,
        )
          .then((data) => {
            if (isActive) setRecentNews(Array.isArray(data) ? data as NewsItem[] : []);
          })
          .catch((error: unknown) => console.error("뉴스 불러오기 실패:", error)),
        fetchJson<unknown>(`${process.env.NEXT_PUBLIC_API_URL}/posts/hot`)
          .then((data) => {
            if (isActive) setHotIssues(Array.isArray(data) ? data as Post[] : []);
          })
          .catch((error: unknown) => console.error("핫 이슈 불러오기 실패:", error)),
        fetchJson<unknown>(`${process.env.NEXT_PUBLIC_API_URL}/posts${regionQuery}`)
          .then((data) => {
            if (!isActive) return;
            const posts = getItems<Post>(data);
            setRecentPosts(posts.filter((post) => post.post_type !== "ISSUE").slice(0, 4));
            setRecentIssues(posts.filter((post) => post.post_type === "ISSUE").slice(0, 4));
          })
          .catch((error: unknown) => console.error("게시글 불러오기 실패:", error)),
        fetchJson<unknown>(`${process.env.NEXT_PUBLIC_API_URL}/volunteers${regionQuery}`)
          .then((data) => {
            if (isActive) setRecentVolunteers(getItems<Volunteer>(data).slice(0, 4));
          })
          .catch((error: unknown) => console.error("참여활동 불러오기 실패:", error)),
      ];

      await Promise.all(requests);
    };

    void loadHomeData();
    return () => {
      isActive = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-20 font-sans">
      <main className="max-w-[1200px] mx-auto px-4 pt-6">

        <CommunityDragon />
        
        {/* 1. 메인 히어로 배너 */}
        <section className="relative bg-gradient-to-br from-blue-600 via-blue-500 to-indigo-600 rounded-2xl p-6 md:px-10 md:py-8 text-white shadow-lg mb-6 overflow-hidden flex flex-col md:flex-row justify-between items-center">
          <div className="z-10 relative w-full md:w-auto flex flex-col items-start">
            <div className="inline-flex items-center gap-1.5 mb-3 bg-white/20 backdrop-blur-md border border-white/30 px-3 py-1 rounded-full text-xs font-bold shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </span>
              현재 {regionName} 접속 중
            </div>
            
            <h1 className="text-2xl md:text-3xl font-black mb-2 leading-snug tracking-tight">
              이웃과 함께 만드는 <span className="text-yellow-300 drop-shadow-sm">그린 커뮤니티</span>
            </h1>
            <p className="text-blue-50 text-sm md:text-base font-medium opacity-90 max-w-lg">
              오늘의 미션을 달성하고 포인트를 모아 동네 상점에서 따뜻한 커피로 교환해 보세요!
            </p>
          </div>
          
          <div className="z-10 mt-5 md:mt-0 shrink-0 w-full md:w-auto">
            <Link className="group w-full md:w-auto relative inline-flex items-center justify-center bg-white text-blue-600 font-bold text-sm md:text-base py-3 px-6 rounded-full shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 overflow-hidden" href="/missions">
              <span className="relative z-10 flex items-center gap-1.5">오늘의 미션 시작 <span className="group-hover:translate-x-1 transition-transform">➔</span></span>
              <div className="absolute inset-0 h-full w-full scale-0 rounded-full transition-all duration-300 group-hover:scale-100 group-hover:bg-blue-50/50"></div>
            </Link>
          </div>

          <div className="absolute -right-10 -top-10 w-64 h-64 bg-white opacity-10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="absolute right-20 -bottom-10 w-48 h-48 bg-yellow-300 opacity-15 rounded-full blur-2xl pointer-events-none"></div>
        </section>

        {/* 1.5. 퀵 액션 카드 */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Link className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 hover:border-blue-300 hover:shadow-md transition-all flex flex-col items-center justify-center gap-2 group" href="/missions">
            <div className="w-12 h-12 bg-blue-50 rounded-full flex items-center justify-center text-xl group-hover:scale-110 transition-transform">🎯</div>
            <span className="font-bold text-sm text-gray-800">미션 인증</span>
          </Link>
          <Link className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 hover:border-red-300 hover:shadow-md transition-all flex flex-col items-center justify-center gap-2 group" href="/posts">
            <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center text-xl group-hover:scale-110 transition-transform">💡</div>
            <span className="font-bold text-sm text-gray-800">의견 제안</span>
          </Link>
          <Link className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 hover:border-green-300 hover:shadow-md transition-all flex flex-col items-center justify-center gap-2 group" href="/volunteers">
            <div className="w-12 h-12 bg-green-50 rounded-full flex items-center justify-center text-xl group-hover:scale-110 transition-transform">🙋‍♀️</div>
            <span className="font-bold text-sm text-gray-800">참여 활동</span>
          </Link>
          <Link className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 hover:border-yellow-300 hover:shadow-md transition-all flex flex-col items-center justify-center gap-2 group" href="/shop">
            <div className="w-12 h-12 bg-yellow-50 rounded-full flex items-center justify-center text-xl group-hover:scale-110 transition-transform">🎁</div>
            <span className="font-bold text-sm text-gray-800">포인트 상점</span>
          </Link>
        </section>

        {/* 2. 메인 콘텐츠 그리드 (7:3) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* 🟦 좌측 메인 영역 (70%) */}
          <div className="lg:col-span-8 space-y-8">
            
            {/* 🔥 핫 이슈 섹션 */}
            <section className="bg-white p-7 rounded-3xl border border-gray-100 shadow-sm">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-extrabold text-gray-900 flex items-center gap-2">
                  <span className="bg-red-100 text-red-600 p-2 rounded-xl text-lg">🔥</span> 지금 뜨는 핫 이슈
                </h2>
                <Link className="text-sm font-bold text-gray-400 hover:text-red-500 bg-gray-50 px-4 py-2 rounded-lg transition-colors" href="/posts">더 보기</Link>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {hotIssues.length > 0 ? (
                  hotIssues.map((issue) => (
                    <Link className="bg-gradient-to-b from-white to-gray-50 p-5 rounded-2xl border border-gray-200 hover:border-red-300 hover:shadow-lg hover:-translate-y-1 transition-all group flex flex-col h-full relative overflow-hidden" href={`/posts/${issue.id}`} key={issue.id}>
                      <div className="absolute top-0 left-0 w-full h-1 bg-red-400 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                      
                      <div className="flex justify-between items-start mb-4">
                        <div className="flex gap-1 items-center flex-wrap">
                          {issue.is_notice && <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200">📢 공지</span>}
                          {issue.author_is_admin && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-800 text-white">👑 관리자</span>}
                          <span className={`text-[10px] font-extrabold px-2 py-1 rounded-md shadow-sm ${
                            issue.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : 
                            issue.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'
                          }`}>
                            {issue.issue_status === 'RESOLVED' ? '해결완료' : issue.issue_status === 'PARTICIPATING' ? '참여 중' : '검토 중'}
                          </span>
                        </div>
                      </div>
                      <h3 className="font-bold text-gray-900 line-clamp-2 mb-2 text-sm group-hover:text-red-600 transition-colors leading-snug">{issue.title}</h3>
                      <p className="text-xs text-gray-500 line-clamp-2 mt-auto leading-relaxed">{issue.content}</p>
                    </Link>
                  ))
                ) : (
                  <div className="col-span-3 py-12 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                    <span className="text-3xl mb-3 block">📭</span>
                    <p className="text-gray-500 text-sm font-medium">현재 등록된 지역 이슈가 없습니다.</p>
                  </div>
                )}
              </div>
            </section>

            {/* 📰 게시판 2단 분할 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* 생활 의견 */}
              <section className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6">
                <div className="flex justify-between items-center mb-5">
                  <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                    <span className="bg-blue-100 text-blue-600 p-2 rounded-xl text-base">💡</span> 생활 의견
                  </h3>
                  <Link className="text-blue-500 hover:bg-blue-50 p-1.5 rounded-full transition-colors" href="/posts"><span className="sr-only">더보기</span>➔</Link>
                </div>
                <div className="space-y-3">
                  {recentIssues.length > 0 ? (
                    recentIssues.map((issue) => (
                      <Link className="flex flex-col p-3.5 bg-gray-50 rounded-2xl hover:bg-white hover:shadow-md border border-transparent hover:border-blue-100 transition-all group" href={`/posts/${issue.id}`} key={issue.id}>
                        <div className="flex justify-between items-center mb-1.5">
                          <div className="flex items-center gap-1">
                            {issue.is_notice && <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">공지</span>}
                            {issue.author_is_admin && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-800 text-white">👑 관리자</span>}
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${issue.issue_status === 'RESOLVED' ? 'text-green-600 bg-green-100' : 'text-blue-600 bg-blue-100'}`}>
                              {issue.issue_status === 'RESOLVED' ? '해결됨' : '진행중'}
                            </span>
                          </div>
                          <span className="text-[10px] text-gray-400 shrink-0 ml-2">{new Date(issue.created_at + 'Z').toLocaleDateString()}</span>
                        </div>
                        <h4 className="font-bold text-gray-800 truncate text-sm group-hover:text-blue-600 transition-colors">{issue.title}</h4>
                      </Link>
                    ))
                  ) : (
                    <p className="text-sm text-gray-500 text-center py-8 bg-gray-50 rounded-xl">등록된 의견이 없습니다.</p>
                  )}
                </div>
              </section>

              {/* 우리동네 이야기 */}
              <section className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6">
                <div className="flex justify-between items-center mb-5">
                  <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                    <span className="bg-orange-100 text-orange-600 p-2 rounded-xl text-base">🏘</span> 동네 소식
                  </h3>
                  <Link className="text-orange-500 hover:bg-orange-50 p-1.5 rounded-full transition-colors" href="/posts"><span className="sr-only">더보기</span>➔</Link>
                </div>
                <div className="space-y-3">
                  {recentPosts.length > 0 ? (
                    recentPosts.map((post) => (
                      <Link className="flex gap-3 items-center p-3 bg-white rounded-2xl hover:bg-orange-50/30 border border-gray-100 hover:border-orange-200 transition-all group" href={`/posts/${post.id}`} key={post.id}>
                        <div className="w-9 h-9 bg-gray-100 rounded-full flex items-center justify-center text-gray-400 group-hover:bg-orange-100 group-hover:text-orange-500 shrink-0 transition-colors">
                          👤
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1 mb-0.5">
                            {post.is_notice && <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">공지</span>}
                            {post.author_is_admin && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-800 text-white">👑 관리자</span>}
                            <h4 className="font-bold text-gray-800 truncate text-sm group-hover:text-orange-600 transition-colors ml-1">{post.title}</h4>
                          </div>
                          <p className="text-[10px] text-gray-400">{new Date(post.created_at + "Z").toLocaleDateString("ko-KR")}</p>
                        </div>
                      </Link>
                    ))
                  ) : (
                    <p className="text-sm text-gray-500 text-center py-8 bg-gray-50 rounded-xl">아직 올라온 소식이 없습니다.</p>
                  )}
                </div>
              </section>
            </div>

            {/* 📰 지역 뉴스 섹션 */}
            <section className="bg-white rounded-3xl shadow-sm border border-gray-100 p-7">
              <div className="flex justify-between items-center mb-4 border-b border-gray-100 pb-4">
                <h3 className="text-xl font-extrabold text-gray-900 flex items-center gap-2">
                  <span className="bg-indigo-100 text-indigo-600 p-2 rounded-xl text-lg">📰</span> 오늘의 지역 뉴스
                </h3>
              </div>
              <ul className="divide-y divide-gray-100">
                {recentNews.length > 0 ? (
                  recentNews.map((news) => (
                    <li key={news.id} className="py-3.5 flex gap-4 items-center group transition-colors hover:bg-gray-50 px-2 rounded-lg -mx-2">
                      <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md shrink-0">{regionName}</span>
                      <a href={news.link} target="_blank" rel="noopener noreferrer" className="flex-1 truncate text-gray-700 font-medium group-hover:text-blue-600 transition-colors">
                        {news.title}
                      </a>
                      <span className="text-xs text-gray-400 whitespace-nowrap hidden sm:block">{news.date}</span>
                    </li>
                  ))
                ) : (
                  <p className="text-sm text-gray-500 text-center py-8 bg-gray-50 rounded-xl mt-2">최신 뉴스를 불러오는 중입니다...</p>
                )}
              </ul>
            </section>
            
          </div>

          {/* 🟨 우측 사이드바 영역 */}
          <aside className="lg:col-span-4 space-y-6">
            
            <div className="space-y-6">
              {/* 미션 위젯 */}
              <div className="transform transition-transform hover:-translate-y-1 duration-300">
                <HomeMissionWidget/>
              </div>

              {/* 🙋 이번 주 참여활동 */}
              <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
                <div className="flex justify-between items-center mb-5 border-b border-gray-100 pb-3">
                  <h3 className="font-extrabold text-gray-900 text-lg flex items-center gap-2">
                    <span className="bg-green-100 text-green-600 p-1.5 rounded-xl text-base">🙋</span> 함께해요
                  </h3>
                  <Link className="text-xs font-bold text-gray-400 hover:text-green-600 transition-colors" href="/volunteers">전체보기</Link>
                </div>
                <div className="space-y-4">
                  {recentVolunteers.length > 0 ? (
                    recentVolunteers.map((vol) => (
                      <div key={vol.id} className="bg-white p-4 rounded-2xl border border-gray-100 hover:border-green-300 hover:shadow-md transition-all group relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-12 h-12 bg-green-50 rounded-bl-full -z-10 group-hover:scale-150 transition-transform"></div>
                        <h4 className="font-extrabold text-gray-900 text-sm truncate mb-2 pr-4">{vol.title}</h4>
                        <div className="flex justify-between items-end">
                          <div className="text-xs text-gray-500 space-y-1">
                            <p className="flex items-center gap-1">👥 <span className="font-medium">{vol.capacity}명 모집</span></p>
                            <p className="flex items-center gap-1">💰 <span className="font-bold text-blue-600">{vol.reward_point}P 지급</span></p>
                          </div>
                          <Link className="bg-gray-900 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg hover:bg-green-600 hover:shadow-md transition-all" href={`/volunteers/${vol.id}`}>
                            참여하기
                          </Link>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-8 bg-gray-50 rounded-2xl">
                      <p className="text-xs text-gray-500">진행 중인 활동이 없습니다.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

          </aside>
        </div>
      </main>
    </div>
  );
}