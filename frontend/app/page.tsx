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
      const newsQuery = selectedRegionName === "용인시" ? "용인시" : `${selectedRegionName} 뉴스`;
      const requests = [
        fetchJson<unknown>(
          `${process.env.NEXT_PUBLIC_API_URL}/news?query=${encodeURIComponent(newsQuery)}`,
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
  <div className="home-blue">
    <div className="home-shell">
      <div className="home-intro">
        <h1>우리 동네, 모여용</h1>
        <span className="home-badge">{regionName}</span>
      </div>

      <nav className="home-shortcuts" aria-label="주요 서비스">
        {[
          { href: "/posts", icon: "💬", title: "동네 이야기" },
          { href: "/volunteers", icon: "🙌", title: "함께하는 활동" },
          { href: "/missions", icon: "🎯", title: "오늘의 미션" },
          { href: "/shop", icon: "🎁", title: "포인트 상점" },
        ].map(({ href, icon, title }) => (
          <Link href={href} key={href}>
            <span aria-hidden="true">{icon}</span>
            <strong>{title}</strong>
            <span aria-hidden="true">↗</span>
          </Link>
        ))}
      </nav>

      <div className="home-columns">
        <div className="home-stack">
          {[
            { title: "지금 관심받는 이야기", items: hotIssues },
            { title: "이웃들의 생활 의견", items: recentIssues },
            { title: "새로운 동네 소식", items: recentPosts },
          ].map(({ title, items }) => (
            <section className="home-card" key={title}>
              <header>
                <h2>{title}</h2>
                <Link href="/posts" aria-label={`${title} 더 보기`}>더 보기 →</Link>
              </header>
              {items.length ? (
                <ul>
                  {items.map((post) => (
                    <li key={post.id}>
                      <Link className="home-row" href={`/posts/${post.id}`}>
                        <div className="home-item">
                          <div className="home-meta">
                            {post.is_notice && <span className="home-badge">공지</span>}
                            {post.author_is_admin && <span>관리자</span>}
                            {post.post_type === "ISSUE" && (
                              <span className="home-badge">
                                {post.issue_status === "RESOLVED" ? "해결됨"
                                  : post.issue_status === "PARTICIPATING" ? "참여 중" : "검토 중"}
                              </span>
                            )}
                          </div>
                          <h3>{post.title}</h3>
                          <p className="home-excerpt">{post.content}</p>
                        </div>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="home-empty">아직 등록된 이야기가 없어요.</p>}
            </section>
          ))}

          <section className="home-card">
            <header><h2>오늘의 지역 뉴스</h2></header>
            <ul>
              {recentNews.map((news) => (
                <li key={news.id}>
                  <a className="home-row" href={news.link} target="_blank" rel="noopener noreferrer">
                    <span className="home-item">{news.title}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                </li>
              ))}
            </ul>
            {!recentNews.length && <p className="home-empty">표시할 뉴스가 없어요.</p>}
          </section>
        </div>

        <aside className="home-stack" aria-label="미션과 주민 활동">
          <HomeMissionWidget />
          <section className="home-card">
            <header>
              <h2>이웃과 함께해요</h2>
              <Link href="/volunteers">전체 보기 →</Link>
            </header>
            <ul>
              {recentVolunteers.map((activity) => (
                <li key={activity.id}>
                  <Link className="home-row" href={`/volunteers/${activity.id}`}>
                    <div className="home-item">
                      <h3>{activity.title}</h3>
                      <p>{activity.capacity}명 모집 · <b>{activity.reward_point}P</b></p>
                    </div>
                    <span aria-hidden="true">→</span>
                  </Link>
                </li>
              ))}
            </ul>
            {!recentVolunteers.length && <p className="home-empty">모집 중인 활동이 없어요.</p>}
          </section>
          <CommunityDragon />
        </aside>
      </div>
    </div>
  </div>
  );
}
