"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Post {
  id: number;
  title: string;
  created_at: string;
}

interface Volunteer {
  id: number;
  title: string;
  capacity: number;
  reward_point: number;
}

const MOCK_NEWS = [
  { id: 1, title: "📢 제9기 지역보건의료계획 주민 설문", type: "기흥구", date: "09.10" },
  { id: 2, title: "🚧 신갈동 일대 도로 포장 공사 안내", type: "기흥구", date: "09.09" },
  { id: 3, title: "🎪 추석맞이 자동차 무상점검", type: "용인시 전체", date: "09.08" }
];

const MOCK_ISSUES = [
  { id: 1, title: "기흥역 버스정류장 비가림막 설치", likes: 24, comments: 8, status: "검토 중" },
  { id: 2, title: "신갈천 산책로 야간조명 부족", likes: 18, comments: 6, status: "주민 참여 중" }
];

export default function HomePage() {
  const [regionName, setRegionName] = useState("용인시");
  const [recentPosts, setRecentPosts] = useState<Post[]>([]);
  const [recentVolunteers, setRecentVolunteers] = useState<Volunteer[]>([]);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    let regionIdParam = "";

    setIsLoggedIn(!!token);

    if (token) {
      try {
        const payload = JSON.parse(atob(token.split(".")[1]));
        regionIdParam = `?region_id=${payload.region_id}`;

        // 현재는 테스트용으로 기흥구 사용
        setRegionName("기흥구");
      } catch (e) {
        console.error("토큰 파싱 실패:", e);
      }
    }

    fetch(`http://127.0.0.1:8000/posts${regionIdParam}`)
      .then((res) => res.json())
      .then((data) => setRecentPosts(data.slice(0, 3)))
      .catch((err) => console.error("게시글 불러오기 실패:", err));

    fetch(`http://127.0.0.1:8000/volunteers${regionIdParam}`)
      .then((res) => res.json())
      .then((data) => setRecentVolunteers(data.slice(0, 3)))
      .catch((err) => console.error("참여활동 불러오기 실패:", err));
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      {/* 상단 네비게이션 */}
      <header className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="text-xl font-bold text-blue-600"
            >
              우리동네 ON
            </Link>

            <nav className="hidden sm:flex gap-5">
              {/* 현재 메인 화면 */}
              <Link
                href="/"
                className="text-sm font-bold text-blue-600 border-b-2 border-blue-600 pb-1"
              >
                홈
              </Link>

              {/* 전체 게시판 */}
              <Link
                href="/posts"
                className="text-sm font-medium text-gray-500 hover:text-gray-900"
              >
                동네 소식
              </Link>

              {/* 봉사 및 주민 활동 */}
              <Link
                href="/volunteers"
                className="text-sm font-medium text-gray-500 hover:text-gray-900"
              >
                지역 참여
              </Link>

              {/* 마이페이지 */}
              <Link
                href="/my"
                className="text-sm font-medium text-gray-500 hover:text-gray-900"
              >
                마이페이지
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {isLoggedIn ? (
              <Link
                href="/my"
                className="text-sm bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700"
              >
                내 정보
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-sm bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700"
                >
                  로그인
                </Link>

                <Link
                  href="/signup"
                  className="text-sm border border-gray-300 bg-white px-4 py-2 rounded-md hover:bg-gray-50"
                >
                  회원가입
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* 메인 */}
      <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">

        {/* 지역 제목 */}
        <div className="flex items-center gap-2">
          <span className="text-2xl">📍</span>
          <h2 className="text-3xl font-extrabold text-gray-900">
            {regionName}
            <span className="text-blue-600 font-semibold text-2xl ml-2">
              오늘의 우리동네
            </span>
          </h2>
        </div>

        {/* 오늘의 용인 */}
        <section className="bg-white rounded-xl shadow-sm border p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold">
              📰 오늘의 용인
            </h3>

            <span className="text-sm text-gray-400">
              최신 소식
            </span>
          </div>

          <ul className="space-y-3">
            {MOCK_NEWS.map((news) => (
              <li
                key={news.id}
                className="flex gap-4 items-center text-gray-700 hover:text-blue-600 cursor-pointer transition"
              >
                <span className="text-sm font-semibold text-blue-500 bg-blue-50 px-2 py-1 rounded">
                  {news.type}
                </span>

                <span className="flex-1 truncate">
                  {news.title}
                </span>

                <span className="text-sm text-gray-400">
                  {news.date}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* 게시판 + 참여활동 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

          {/* 우리동네 이야기 */}
          <section className="bg-white rounded-xl shadow-sm border p-6 flex flex-col">
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h3 className="text-lg font-bold">
                🏘 우리동네 이야기
              </h3>

              <Link
                href="/posts"
                className="text-sm text-gray-500 hover:text-gray-800"
              >
                더보기 →
              </Link>
            </div>

            <div className="flex-1 space-y-4">
              {recentPosts.length > 0 ? (
                recentPosts.map((post) => (
                  <Link
                    key={post.id}
                    href={`/posts/${post.id}`}
                    className="block border border-gray-100 p-4 rounded-lg hover:bg-gray-50 transition"
                  >
                    <h4 className="font-semibold text-gray-900 truncate mb-1">
                      {post.title}
                    </h4>

                    <p className="text-xs text-gray-400">
                      {new Date(
                        post.created_at + "Z"
                      ).toLocaleDateString("ko-KR")}
                    </p>
                  </Link>
                ))
              ) : (
                <p className="text-sm text-gray-500 text-center py-8">
                  아직 올라온 소식이 없습니다.
                </p>
              )}
            </div>
          </section>

          {/* 이번 주 참여활동 */}
          <section className="bg-white rounded-xl shadow-sm border p-6 flex flex-col">
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h3 className="text-lg font-bold">
                🙋 이번 주 참여활동
              </h3>

              <Link
                href="/volunteers"
                className="text-sm text-gray-500 hover:text-gray-800"
              >
                더보기 →
              </Link>
            </div>

            <div className="flex-1 space-y-4">
              {recentVolunteers.length > 0 ? (
                recentVolunteers.map((vol) => (
                  <div
                    key={vol.id}
                    className="flex justify-between items-center border border-gray-100 p-4 rounded-lg hover:bg-gray-50 transition"
                  >
                    <div>
                      <h4 className="font-semibold text-gray-900 truncate mb-1">
                        {vol.title}
                      </h4>

                      <p className="text-xs text-gray-500">
                        모집인원: {vol.capacity}명 ·{" "}
                        <span className="text-blue-500 font-semibold">
                          {vol.reward_point}P
                        </span>
                      </p>
                    </div>

                    <Link
                      href="/volunteers"
                      className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded hover:bg-blue-700"
                    >
                      참여
                    </Link>
                  </div>
                ))
              ) : (
                <p className="text-sm text-gray-500 text-center py-8">
                  모집 중인 활동이 없습니다.
                </p>
              )}
            </div>
          </section>
        </div>

        {/* 주요 이슈 */}
        <section className="bg-blue-50 rounded-xl shadow-sm border border-blue-100 p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-gray-900">
              🔥 우리동네 주요 이슈
            </h3>

            <Link
              href="/posts"
              className="text-sm text-gray-500 hover:text-gray-800"
            >
              더보기 →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {MOCK_ISSUES.map((issue) => (
              <div
                key={issue.id}
                className="bg-white p-4 rounded-lg shadow-sm border border-gray-100"
              >
                <h4 className="font-bold text-gray-900 mb-2 truncate">
                  {issue.title}
                </h4>

                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">
                    👍 {issue.likes} 💬 {issue.comments}
                  </span>

                  <span className="text-blue-600 font-semibold">
                    {issue.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

      </main>
    </div>
  );
}