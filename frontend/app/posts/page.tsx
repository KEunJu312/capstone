"use client";
import Image from "next/image";
import { can } from "@/app/lib/permissions";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { readApiError } from "@/app/lib/api";
import VerificationNotice from "../components/VerificationNotice";
import IssueBriefFields, { emptyIssueBrief } from "../components/IssueBriefFields";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import NewsBoard from "../components/NewsBoard";
import PostPreview from "../components/PostPreview";
import RegionPicker from "../components/RegionPicker";
import ServiceTitle from "../components/ServiceTitle";
import { shortRegion, type RegionFilter } from "../lib/region";

interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number | null;
  region_id: number;
  region_name?: string;
  post_type: string;
  issue_status: string | null;
  created_at: string;
  is_notice: boolean;
  author_nickname?: string;
  like_count?: number;
  scrap_count?: number;
  comment_count?: number;
  image_url?: string | null;
}

interface Region {
  id: number;
  name: string;
}

export default function PostsPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<RegionFilter>("all");
  const [previousRegion, setPreviousRegion] = useState({ district: "기흥구" });
  
  const [activeTab, setActiveTab] = useState<"ALL" | "GENERAL" | "ISSUE" | "NEWS">("ALL");

  const [searchQuery, setSearchQuery] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Publish the allocated browser resource; cleanup revokes exactly this URL.
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const [postType, setPostType] = useState("GENERAL"); 
  const [issueBrief, setIssueBrief] = useState(emptyIssueBrief);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(false);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isNotice, setIsNotice] = useState(false);
  const [, setCurrentUserId] = useState<number>(0);
  const [isAdmin, setIsAdmin] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const request = useRef<AbortController | null>(null);

  const fetchPosts = useCallback(async (regionId: RegionFilter, tab: "ALL" | "GENERAL" | "ISSUE" | "NEWS", query: string = "", page: number = 1) => {
    request.current?.abort();
    if (tab === "NEWS") { setIsFetching(false); return; }
    const controller = new AbortController();
    request.current = controller;
    setIsFetching(true);
    setError(null);
    
    try {
      let url = `${process.env.NEXT_PUBLIC_API_URL}/posts`;
      const params = new URLSearchParams();
      
      params.set("city", "용인시");
      if (typeof regionId === "object") {
        params.set("district", regionId.district);
      }
      if (tab !== "ALL") params.append("post_type", tab); 
      if (query) params.append("search", query);
      
      params.append("page", String(page));
      params.append("page_size", "10");
      
      const queryString = params.toString();
      if (queryString) url += `?${queryString}`;

      const res = await fetch(url, { headers: localStorage.getItem("token") ? { Authorization: `Bearer ${localStorage.getItem("token")}` } : {}, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
      if (res.ok) {
        const data = await res.json();
        setPosts(data.items);
        setTotalPages(data.total_pages);
        setCurrentPage(data.current_page);
      } else {
        setError("데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } catch {
      if (controller.signal.aborted) return;
      setError("서버 응답이 지연되거나 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      if (!controller.signal.aborted) setIsFetching(false);
    }
  }, []);

  useEffect(() => {
    const initData = async () => {
      const requestedTab = new URLSearchParams(window.location.search).get("tab");
      const initialTab = requestedTab === "GENERAL" || requestedTab === "ISSUE" || requestedTab === "NEWS" ? requestedTab : "ALL";
      setActiveTab(initialTab);
      if (initialTab === "GENERAL" || initialTab === "ISSUE") setPostType(initialTab);
      const token = localStorage.getItem("token");
      setIsLoggedIn(!!token);
      let availableRegions: Region[] = [];

      try {
        const regRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions`, { signal: AbortSignal.timeout(5000) });
        if (regRes.ok) {
          const regData = await regRes.json();
          setRegions(regData);
          availableRegions = regData;
        }
      } catch (err) {
        console.error(err);
      }

      let defaultRegion: RegionFilter = "all";
      if (token) {
        try {
          const userRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
            headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000)
          });
          if (userRes.status === 401) {
            localStorage.removeItem("token");
            setIsLoggedIn(false);
            window.dispatchEvent(new Event("auth-changed"));
          } else if (userRes.ok) {
            const userData = await userRes.json();
            setIsAdmin(can(userData, "posts.moderate"));
            setCurrentUserId(userData.id);
            const district = availableRegions.find(region => region.id === userData.region_id)?.name.match(/기흥구|수지구|처인구/)?.[0];
            if (district) {
              defaultRegion = { district };
              setPreviousRegion({ district });
            }
          }
        } catch { setIsLoggedIn(false); }
      }
      setSelectedRegion(defaultRegion);
      fetchPosts(defaultRegion, initialTab, "", 1);
    };
    initData();
  }, [fetchPosts]);

  const handleRegionChange = (area: RegionFilter) => {
    if (area !== "all") setPreviousRegion(area);
    setSelectedRegion(area);
    fetchPosts(area, activeTab, searchQuery, 1);
  };
  const regionLabel = selectedRegion === "all" ? "용인시 전체"
    : selectedRegion.district;

  const handleTabChange = (tabId: "ALL" | "GENERAL" | "ISSUE" | "NEWS") => {
    setActiveTab(tabId);
    setIsFormOpen(false);
    const url = new URL(window.location.href); url.searchParams.set("tab", tabId); window.history.replaceState(null, "", url);
    if (tabId === "GENERAL") setPostType("GENERAL");
    if (tabId === "ISSUE") setPostType("ISSUE");
    fetchPosts(selectedRegion, tabId, searchQuery, 1); 
  };

  const handlePageChange = (page: number) => {
    fetchPosts(selectedRegion, activeTab, searchQuery, page);
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    if (!token) return;

    setLoading(true);
    setSubmitError("");
    try {
      const payload = { title, content, post_type: postType, is_notice: isAdmin ? isNotice : false, is_anonymous: isAnonymous,
        ...(postType === "ISSUE" && !(isAdmin && isNotice) ? { issue_brief: issueBrief } : {}) };
      const body = new FormData();
      if (photo) {
        for (const [key, value] of Object.entries(payload)) body.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
        body.append("file", photo);
      }
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts${photo ? "/with-image" : ""}`, {
        method: "POST", headers: photo ? { Authorization: `Bearer ${token}` } : { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: photo ? body : JSON.stringify(payload), signal: AbortSignal.timeout(photo ? 30000 : 8000),
      });

      if (res.ok) {
        setTitle("");
        setContent("");
        setIssueBrief(emptyIssueBrief);
        setPhoto(null);
        setIsNotice(false); 
        
        if (activeTab === "ALL") setPostType("GENERAL");
        
        setIsFormOpen(false); 
        fetchPosts(selectedRegion, activeTab, searchQuery, 1);
      } else {
        setSubmitError(await readApiError(res, "게시물을 등록하지 못했습니다. 입력 내용을 확인해주세요."));
      }
    } catch { setSubmitError("서버와 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-20 font-sans">
      <main className="service-page-main max-w-[900px] mx-auto p-4 space-y-8 mt-6">
        <VerificationNotice />
        
        <header className="board-heading">
          <ServiceTitle icon="article">{regionLabel} 동네 소식</ServiceTitle>
          <RegionPicker currentName={previousRegion.district} onSelect={handleRegionChange} />
          <button type="button" className="nav-auth" aria-pressed={selectedRegion === "all"}
            onClick={() => handleRegionChange(selectedRegion === "all" ? previousRegion : "all")}>
            {selectedRegion === "all" ? `${previousRegion.district}만 보기` : "용인시 전체 보기"}
          </button>
        </header>

        {activeTab !== "NEWS" && <>
        <form 
          onSubmit={(e) => {
            e.preventDefault();
            fetchPosts(selectedRegion, activeTab, searchQuery, 1); 
          }} 
          className="flex gap-2"
        >
          <div className="relative flex-1">

            <input
              type="text"
              placeholder="궁금한 소식이나 내용을 검색해 보세요!"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full border border-gray-200 rounded-2xl pl-4 pr-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm bg-white"
            />
          </div>
          <button type="submit" className="bg-gray-900 text-white px-8 py-3.5 rounded-2xl text-sm font-bold hover:bg-blue-600 transition-colors shadow-sm whitespace-nowrap">
            검색
          </button>
        </form>
        </>}

        <div className="flex gap-2 border-b border-gray-200 pb-0 overflow-x-auto">
          {[{ id: "ALL", label: "전체보기" }, { id: "GENERAL", label: " 동네 이야기" }, { id: "ISSUE", label: " 생활 의견" }, { id: "NEWS", label: "오늘의 뉴스" }].map(tab => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id as "ALL" | "GENERAL" | "ISSUE" | "NEWS")}
              className={`px-2 sm:px-6 py-3 min-h-11 whitespace-nowrap text-sm font-bold rounded-t-2xl transition-all ${
                activeTab === tab.id 
                  ? "bg-blue-600 text-white shadow-[0_-4px_10px_rgba(37,99,235,0.2)]" 
                  : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "NEWS" ? <NewsBoard region={selectedRegion} /> : <>
        {isLoggedIn && (
          !isFormOpen ? (
            <button
              onClick={() => setIsFormOpen(true)}
              className="w-full bg-white border-2 border-dashed border-gray-300 rounded-2xl py-7 text-gray-500 font-bold hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/30 transition-all flex flex-col sm:flex-row justify-center items-center gap-2 shadow-sm group"
            >

              <span>게시물 작성</span>
            </button>
          ) : (
        <form onSubmit={handleCreatePost} className="bg-white p-8 rounded-2xl shadow-lg border border-blue-100 space-y-6">
              <div className="flex justify-between items-start border-b border-gray-100 pb-4">
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                     게시물 작성
                  </h3>
                </div>
                <button type="button" onClick={() => setIsFormOpen(false)} className="text-gray-400 hover:text-red-500 bg-gray-50 hover:bg-red-50 rounded-full w-8 h-8 flex items-center justify-center transition-colors">
                  ×
                </button>
              </div>

              {isAdmin && (
                <label className="flex items-center gap-2 cursor-pointer w-fit p-3 bg-[#DFF0FF] rounded-xl border border-blue-100 transition-colors hover:bg-blue-100">
                  <input 
                    type="checkbox" 
                    checked={isNotice}
                    onChange={(e) => setIsNotice(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-[#DFF0FF]0"
                  />
                  <span className="text-sm font-bold text-blue-800"> 이 글을 공지사항으로 등록하여 상단에 고정합니다.</span>
                </label>
              )}

              <div className="flex flex-col md:flex-row gap-6">
                <div className="md:w-1/3 flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">게시판 분류</label>
                  {activeTab === "ALL" ? (
                    <select aria-label="게시판 분류" value={postType} onChange={event => setPostType(event.target.value)} className="board-input">
                      <option value="GENERAL">동네 이야기</option><option value="ISSUE">생활 의견</option>
                    </select>
                  ) : <p className="board-category">{activeTab === "ISSUE" ? "생활 의견" : "동네 이야기"}</p>}
                </div>
                
                <div className="md:w-2/3 flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">제목</label>
                  <input
                    type="text"
                    required
                    placeholder="게시물의 제목을 입력해 주세요."
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    className="border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 focus:bg-white transition-colors font-semibold w-full"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-extrabold text-gray-700 ml-1">{postType === "ISSUE" && !isNotice ? "문제 상황" : "상세 내용"}</label>
                <textarea
                  required
                  rows={4}
                  placeholder={postType === "ISSUE" ? "어떤 일이 있었고, 어떤 점이 불편했나요?" : "내용을 입력해 주세요."}
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 focus:bg-white transition-colors resize-none leading-relaxed"
                />
              </div>

              {postType === "ISSUE" && !(isAdmin && isNotice) && <>
                <IssueBriefFields value={issueBrief} onChange={setIssueBrief} disabled={loading} />
                <details className="issue-optional"><summary>건의 초안 미리보기</summary>
                  <p>입력한 내용으로 미리 보는 초안이에요. 게시물 등록 후에도 이웃과 함께 보완할 수 있어요.</p>
                  <dl className="issue-brief"><div><dt>제목</dt><dd>{title || "제목을 적어 주세요."}</dd></div><div><dt>발생 장소·확인일</dt><dd>{issueBrief.location || "장소 미입력"} · {issueBrief.observed_on || "날짜 미입력"}</dd></div><div><dt>문제 상황</dt><dd>{content || "겪은 불편을 적어 주세요."}</dd></div><div><dt>요청할 변화</dt><dd>{issueBrief.desired_change || "아직 정하지 않았어요. 등록 후 함께 논의할 수 있어요."}</dd></div></dl>
                </details>
                <div className="issue-callout"><strong>생활 의견으로 공개돼요</strong><p>등록하면 이웃이 의견을 보탤 수 있어요. 용인시에 자동 접수되지 않으며, 연락처 등 개인정보는 적지 말아 주세요.</p></div>
              </>}

              <div className="post-upload">
                <label>사진 첨부 (선택)<input type="file" accept="image/jpeg,image/png" onChange={event => {
                  const file = event.target.files?.[0]; event.target.value = "";
                  if (!file) return;
                  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024) { setSubmitError("사진은 JPG·PNG 형식, 최대 5MB로 첨부해 주세요."); return; }
                  setPhoto(file); setSubmitError("");
                }} /></label>
                <p>JPG·PNG 1장, 최대 5MB</p>
                {photo && photoPreview && <div><Image unoptimized width={800} height={450} src={photoPreview} alt="첨부 사진 미리보기" className="post-full-image" /><button type="button" className="nav-auth mt-3" onClick={() => setPhoto(null)}>사진 제거</button></div>}
              </div>

              {/*3. UI 체크박스 추가 (공지사항 체크박스 바로 아래나, 버튼 근처에 배치 */}
              {/* 아래 코드를 공지사항 체크박스 밑이나 제목(title) 입력란 근처에 붙여넣으세요 */}
              <label className="flex items-center gap-2 cursor-pointer w-fit p-3 bg-gray-50 rounded-xl border border-gray-200 transition-colors hover:bg-gray-100 mt-2">
                <input 
                  type="checkbox" 
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                <span className="text-sm font-bold text-gray-700"> 익명</span>
              </label>

              {submitError && <p role="alert" className="seed-callout seed-callout-danger">{submitError}</p>}
              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button type="button" onClick={() => setIsFormOpen(false)} className="px-6 py-3.5 rounded-xl text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-all">
                  취소
                </button>
                <button type="submit" disabled={loading} className="bg-blue-600 text-white px-8 py-3.5 rounded-xl text-sm font-bold hover:bg-blue-700 hover:shadow-lg transition-all">
                  {loading ? "등록 중..." : "게시물 등록하기"}
                </button>
              </div>
            </form>
          )
        )}

        <section className="space-y-4">
          {isFetching ? (
            <div className="py-20 text-center bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
              <p className="text-gray-500 font-bold">동네 소식을 불러오는 중입니다...</p>
            </div>
          ) : error ? (
            <div className="py-20 text-center bg-red-50 rounded-2xl border border-red-100 flex flex-col items-center justify-center">

              <p className="text-red-700 font-bold mb-5">{error}</p>
              <button 
                onClick={() => fetchPosts(selectedRegion, activeTab, searchQuery, currentPage)}
                className="bg-white border border-red-200 text-red-600 px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-red-50 shadow-sm transition-all"
              >
                다시 시도하기
              </button>
            </div>
          ) : posts.length === 0 ? (
            <div className="py-24 text-center bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">

              <p className="text-gray-800 font-extrabold text-lg mb-2">등록된 게시물이 없습니다.</p>
              <p className="text-gray-400 text-sm">가장 먼저 이웃들에게 소식을 전해 보세요!</p>
            </div>
          ) : (
            posts.map(post => (
              <Link 
                href={`/posts/${post.id}`}
                key={post.id} 
                className={`block p-6 rounded-2xl shadow-sm border transition-all hover:shadow-md hover:-translate-y-1 ${
                  post.is_notice 
                    ? 'bg-[#DFF0FF] border-transparent hover:border-[#68B4FA]'
                    : 'bg-white border-gray-100 hover:border-blue-300'
                }`}
              >
                <PostPreview post={post} region={shortRegion(post.region_name || regions.find(region => region.id === post.region_id)?.name)} showAuthor>
                <div className="flex flex-wrap items-center gap-2">
                  {post.is_notice && (
                    <span className="notice-label">
                       공지
                    </span>
                  )}
                  <span className={`text-[11px] font-black px-2.5 py-1 rounded-md ${post.post_type === 'ISSUE' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
                    {post.post_type === 'ISSUE' ? ' 생활 의견' : ' 동네 이야기'}
                  </span>
                  
                  {post.post_type === 'ISSUE' && (
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md shadow-sm ${
                      post.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : 
                      post.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'
                    }`}>
                      {post.issue_status === 'RESOLVED' ? '해결완료' : post.issue_status === 'PARTICIPATING' ? '참여 중' : '검토 중'}
                    </span>
                  )}

                  {post.is_notice && (
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-gray-900 text-white shadow-sm">
                       관리자
                    </span>
                  )}
                </div>
                
                </PostPreview>
              </Link>
            ))
          )} 
        </section>

        {totalPages >= 1 && (
          <div className="flex justify-center items-center gap-2 mt-10 pt-4">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
              <button 
                key={pageNum} 
                onClick={() => handlePageChange(pageNum)} 
                className={`w-10 h-10 rounded-full text-sm font-bold transition-all shadow-sm ${
                  currentPage === pageNum 
                    ? "bg-blue-600 text-white hover:bg-blue-700 hover:scale-110" 
                    : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 hover:text-blue-600"
                }`}
              >
                {pageNum}
              </button>
            ))}
          </div>
        )}
        </>}
      </main>
    </div>
  );
}
