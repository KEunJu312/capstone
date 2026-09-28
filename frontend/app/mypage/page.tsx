"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from '@/app/components/ToastContext';

interface MyInfo { id: number; email: string; total_point: number; is_admin: boolean; }
interface PointHistory { id: number; amount: number; description: string; created_at: string; }
interface MyApp { application_id: number; volunteer_id: number; title: string; status: string; cert_status: string | null; cert_id: number | null; cert_image_url: string | null; cert_content: string | null; start_date: string; end_date: string; }
interface AdminCert { cert_id: number; volunteer_id: number; volunteer_title: string; user_email: string; content: string; image_url: string | null; created_at: string; }
interface MyPost { id: number; title: string; category?: string; created_at: string; }
interface MyComment { id: number; post_id: number; post_title: string; content: string; created_at: string; }
interface MyCoupon { id: number; name: string; description: string; price: number; created_at: string; is_used: boolean; }
interface FollowedIssue { id: number; title: string; issue_status: string | null; created_at: string; }
interface MyHostedVol { id: number; title: string; location: string; capacity: number; app_count: number; status: string; created_at: string; end_date: string; activity_type: string; }

export default function MyPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [myInfo, setMyInfo] = useState<MyInfo | null>(null);
  const [myPoints, setMyPoints] = useState<PointHistory[]>([]);
  const [myApps, setMyApps] = useState<MyApp[]>([]);
  const [adminCerts, setAdminCerts] = useState<AdminCert[]>([]);
  const [myPosts, setMyPosts] = useState<MyPost[]>([]);
  const [myComments, setMyComments] = useState<MyComment[]>([]);
  const [myCoupons, setMyCoupons] = useState<MyCoupon[]>([]); 
  const [myFollowedIssues, setMyFollowedIssues] = useState<FollowedIssue[]>([]);
  const [myHostedVols, setMyHostedVols] = useState<MyHostedVol[]>([]);
  
  const [activeTab, setActiveTab] = useState<"POINTS" | "MY_VOLUNTEERS" | "ADMIN_CERTS" | "POSTS" | "COUPONS" | "FOLLOWED_ISSUES">("POINTS");
  const [postSubTab, setPostSubTab] = useState<"POSTS" | "COMMENTS">("POSTS");

  const [certifyingVolId, setCertifyingVolId] = useState<number | null>(null);
  const [certContent, setCertContent] = useState("");
  const [certFile, setCertFile] = useState<File | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const fetchMyData = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) { showToast("로그인이 필요합니다.", "info"); return router.push("/login"); }
    const headers = { Authorization: `Bearer ${token}` };

    try {
      const infoRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, { headers });
      if (infoRes.ok) {
        const info = await infoRes.json();
        setMyInfo(info);
        
        // 🌟 [수정됨] id === 1 하드코딩 대신 is_admin 값으로 관리자 판별
        const isAdminUser = info.is_admin === true || info.email === 'admin@test.com';

        if (isAdminUser) {
          setActiveTab("ADMIN_CERTS");
          fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/admin/certifications`, { headers }).then(res => res.json()).then(setAdminCerts);
        } else {
          fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/points`, { headers }).then(res => res.json()).then(setMyPoints);
          fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/applications`, { headers }).then(res => res.json()).then(setMyApps);
          fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/my-coupons`, { headers }).then(res => res.ok ? res.json() : []).then(setMyCoupons).catch(() => {});
          fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/hosted-volunteers`, { headers }).then(res => res.ok ? res.json() : []).then(setMyHostedVols).catch(() => {});
        }

        fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/posts`, { headers }).then(res => res.ok ? res.json() : []).then(setMyPosts).catch(() => {});
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/comments`, { headers }).then(res => res.ok ? res.json() : []).then(setMyComments).catch(() => {});
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/followed-issues`, { headers }).then(res => res.ok ? res.json() : []).then(setMyFollowedIssues).catch(() => {});
      }
    } catch (err) { console.error(err); }
  }, [router, showToast]);

  useEffect(() => { fetchMyData(); }, [fetchMyData]);

  const handleSubmitCert = async (e: React.FormEvent, volunteerId: number) => {
    e.preventDefault();
    if (!certifyingVolId) return;
    
    const token = localStorage.getItem("token");
    const formData = new FormData();
    formData.append("content", certContent);
    if (certFile) formData.append("file", certFile);

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/certifications`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: formData
    });

    if (res.ok) {
      showToast("인증글과 사진이 성공적으로 등록되었습니다!", "success");
      setCertifyingVolId(null); setCertContent(""); setCertFile(null);
      fetchMyData();
    } else {
      const err = await res.json(); showToast(err.detail, "error");
    }
  };

  const handleCompleteVolunteer = async (volunteerId: number, isOfficial: boolean) => {
    const isAdminUser = myInfo?.is_admin === true || myInfo?.email === 'admin@test.com';
    const msg = isOfficial && isAdminUser 
      ? "이 활동을 마감하고 참여자 전원에게 포인트를 일괄 지급할까요?" 
      : "모집을 조기 마감하시겠습니까?";
    if (!confirm(msg)) return;

    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/complete`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("활동이 성공적으로 마감되었습니다!", "success"); fetchMyData(); } 
    else { const err = await res.json(); showToast(err.detail, "error"); }
  };

  const handleCancelApp = async (volunteerId: number) => {
    if (!confirm("정말 이 활동 신청을 취소하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("취소되었습니다.", "success"); fetchMyData(); } 
    else { const err = await res.json(); showToast(err.detail, "error"); }
  };

  const handleApprove = async (certId: number) => {
    if (!confirm("이 인증을 승인하고 포인트를 지급할까요?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/certifications/${certId}/approve`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("승인 완료!", "success"); fetchMyData(); }
  };

  const handleReject = async (certId: number) => {
    if (!confirm("정말 이 인증을 반려하시겠습니까? (유저가 재인증을 해야합니다)")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/certifications/${certId}/reject`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("반려 처리되었습니다.", "info"); fetchMyData(); }
  };

  if (!myInfo) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
      <p className="text-gray-500 font-medium">내 정보를 불러오는 중입니다...</p>
    </div>
  );

  const isAdminUser = myInfo.is_admin === true || myInfo.email === 'admin@test.com';

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 relative">
      {previewImg && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4" onClick={() => setPreviewImg(null)}>
          <img src={previewImg} alt="원본 사진" className="max-w-full max-h-full rounded-lg shadow-2xl" />
          <p className="absolute top-4 right-4 text-white font-bold cursor-pointer text-lg bg-gray-800 px-3 py-1 rounded-full">✕ 닫기</p>
        </div>
      )}
      
      <main className="max-w-4xl mx-auto p-4 mt-6 space-y-6">
        <section className="bg-gradient-to-r from-green-500 to-blue-500 p-8 rounded-xl shadow-md text-white flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold">{myInfo.email.split('@')[0]} 님</h2>
              {isAdminUser && <span className="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded">관리자</span>}
            </div>
            <p className="text-sm opacity-80 mt-1">{myInfo.email}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-medium opacity-90">사용 가능한 포인트</p>
            <p className="text-4xl font-extrabold mt-1">{(myInfo.total_point ?? 0).toLocaleString()} <span className="text-xl">P</span></p>
          </div>
        </section>

        <div className="flex gap-2 border-b border-gray-200 overflow-x-auto pb-2 scrollbar-hide">
          {isAdminUser ? (
            <button onClick={() => setActiveTab("ADMIN_CERTS")} className={`px-4 py-2 font-semibold whitespace-nowrap transition-colors ${activeTab === "ADMIN_CERTS" ? "border-b-2 border-red-600 text-red-600" : "text-gray-500 hover:text-gray-700"}`}>👑 전체 인증 승인 관리 <span className="bg-red-100 text-red-600 text-xs px-2 py-0.5 rounded-full ml-1">{adminCerts.length}</span></button>
          ) : (
            <>
              <button onClick={() => setActiveTab("POINTS")} className={`px-4 py-2 font-semibold whitespace-nowrap transition-colors ${activeTab === "POINTS" ? "border-b-2 border-blue-600 text-blue-600" : "text-gray-500 hover:text-gray-700"}`}>포인트 내역</button>
              <button onClick={() => setActiveTab("MY_VOLUNTEERS")} className={`px-4 py-2 font-semibold whitespace-nowrap transition-colors ${activeTab === "MY_VOLUNTEERS" ? "border-b-2 border-green-600 text-green-600" : "text-gray-500 hover:text-gray-700"}`}>🤝 나의 봉사 (신청/주최)</button>
              <button onClick={() => setActiveTab("COUPONS")} className={`px-4 py-2 font-semibold whitespace-nowrap transition-colors ${activeTab === "COUPONS" ? "border-b-2 border-pink-600 text-pink-600" : "text-gray-500 hover:text-gray-700"}`}>🎁 내 쿠폰함</button>
            </>
          )}
          <button onClick={() => setActiveTab("FOLLOWED_ISSUES")} className={`px-4 py-2 font-semibold whitespace-nowrap transition-colors ${activeTab === "FOLLOWED_ISSUES" ? "border-b-2 border-yellow-500 text-yellow-600" : "text-gray-500 hover:text-gray-700"}`}>⭐ 관심 이슈</button>
          <button onClick={() => setActiveTab("POSTS")} className={`px-4 py-2 font-semibold whitespace-nowrap transition-colors ${activeTab === "POSTS" ? "border-b-2 border-purple-600 text-purple-600" : "text-gray-500 hover:text-gray-700"}`}>📝 내가 쓴 글/댓글</button>
        </div>

        <section className="space-y-4">
          
          {activeTab === "MY_VOLUNTEERS" && (
            <div className="space-y-8">
              <div>
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2 mb-4">
                  <span className="text-green-600">🙋</span> 내가 신청한 봉사
                </h3>
                {myApps.length === 0 ? <p className="text-gray-500 text-center py-8 bg-white rounded-xl border">신청한 활동이 없습니다.</p> :
                  <div className="grid gap-4">
                    {myApps.map(app => {
                      const canCancel = new Date() <= new Date(app.end_date + 'Z');
                      return (
                        <div key={app.application_id} className="bg-white p-5 rounded-xl shadow-sm border border-green-100 hover:shadow-md transition">
                          <div className="flex justify-between items-center mb-2">
                            <h3 className="font-bold text-lg text-gray-900">{app.title}</h3>
                            <div className="flex gap-2 items-center">
                              {app.cert_status === 'APPROVED' ? <span className="bg-blue-100 text-blue-700 text-xs font-bold px-3 py-1 rounded-full">✅ 인증 승인 완료</span>
                              : app.cert_status === 'PENDING' ? <span className="bg-yellow-100 text-yellow-700 text-xs font-bold px-3 py-1 rounded-full">⏳ 승인 대기중</span>
                              : app.cert_status === 'REJECTED' ? <span className="bg-red-100 text-red-700 text-xs font-bold px-3 py-1 rounded-full border border-red-200">❌ 반려됨 (재인증 필요)</span>
                              : null}
                            </div>
                          </div>
                          
                          <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
                            <span className="text-xs text-gray-500">모집 기간: {new Date(app.start_date + 'Z').toLocaleDateString()} ~ {new Date(app.end_date + 'Z').toLocaleDateString()}</span>
                            
                            <div className="flex gap-2">
                              {(!app.cert_status || app.cert_status === 'REJECTED') && (
                                <>
                                  {canCancel && <button onClick={() => handleCancelApp(app.volunteer_id)} className="text-xs bg-gray-100 hover:bg-red-50 text-gray-600 hover:text-red-600 px-3 py-1.5 rounded-md border transition">신청 취소</button>}
                                  <button onClick={() => setCertifyingVolId(certifyingVolId === app.volunteer_id ? null : app.volunteer_id)} className="bg-green-500 text-white text-xs font-bold px-4 py-2 rounded-md hover:bg-green-600 shadow-sm">📷 활동 인증하기</button>
                                </>
                              )}
                            </div>
                          </div>

                          {app.cert_status && app.cert_status !== 'REJECTED' && (
                            <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200 flex gap-4">
                              {app.cert_image_url && <img src={`${process.env.NEXT_PUBLIC_API_URL}${app.cert_image_url}`} onClick={() => setPreviewImg(`${process.env.NEXT_PUBLIC_API_URL}${app.cert_image_url}`)} className="w-16 h-16 object-cover rounded border cursor-pointer hover:opacity-80 transition" />}
                              <div><p className="text-xs text-gray-500 font-bold mb-1">제출한 소감</p><p className="text-sm text-gray-700">"{app.cert_content}"</p></div>
                            </div>
                          )}

                          {certifyingVolId === app.volunteer_id && (!app.cert_status || app.cert_status === 'REJECTED') && (
                            <form onSubmit={(e) => handleSubmitCert(e, app.volunteer_id)} className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                              {app.cert_status === 'REJECTED' && <p className="text-sm text-red-600 font-bold mb-2">※ 관리자에 의해 반려되었습니다. 내용을 보강해 재제출해주세요.</p>}
                              <div><label className="block text-sm font-semibold mb-1">인증 사진 업로드</label><input type="file" accept="image/*" onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)} className="w-full text-sm bg-white border p-2 rounded cursor-pointer" /></div>
                              <div><label className="block text-sm font-semibold mb-1">활동 소감</label><textarea required value={certContent} onChange={e => setCertContent(e.target.value)} placeholder="활동 내용이나 소감을 적어주세요." className="w-full border p-2 rounded-md text-sm" rows={3} /></div>
                              <div className="flex justify-end gap-2"><button type="button" onClick={() => setCertifyingVolId(null)} className="px-4 py-2 bg-gray-200 rounded text-sm font-bold">취소</button><button type="submit" className="px-4 py-2 bg-green-600 text-white rounded text-sm font-bold">인증 제출</button></div>
                            </form>
                          )}
                        </div>
                      )
                    })}
                  </div>
                }
              </div>

              <div>
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2 mb-4 border-t pt-8">
                  <span className="text-orange-600">📢</span> 내가 주최한 봉사
                </h3>
                {myHostedVols.length === 0 ? <p className="text-gray-500 text-center py-8 bg-white rounded-xl border">주최 중인 활동이 없습니다.</p> :
                  <div className="grid gap-4">
                    {myHostedVols.map(vol => {
                      const isEnded = vol.status === 'COMPLETED' || new Date() > new Date(vol.end_date + 'Z');
                      return (
                        <div key={vol.id} className="bg-white p-5 rounded-xl shadow-sm border border-orange-200 hover:shadow-md transition">
                          <div className="flex justify-between items-center mb-2">
                            <span className={`text-xs font-bold px-2 py-1 rounded ${isEnded ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-700'}`}>
                              {isEnded ? '✅ 모집/활동 종료' : '🏃 진행 중'}
                            </span>
                            <Link href={`/volunteers/${vol.id}`} className="text-xs text-orange-600 font-bold hover:underline">게시글 보기 →</Link>
                          </div>
                          
                          <h3 className="font-bold text-lg text-gray-900 truncate mb-3">{vol.title}</h3>
                          
                          <div className="flex flex-wrap justify-between items-center gap-2 text-sm text-gray-600">
                            <span>신청자: <strong className="text-orange-600">{vol.app_count || 0}</strong> / {vol.capacity}명</span>
                            
                            <div className="flex items-center gap-2">
                              <button onClick={() => setCertifyingVolId(certifyingVolId === vol.id ? null : vol.id)} className="bg-blue-500 text-white text-xs font-bold px-3 py-2 rounded hover:bg-blue-600 transition shadow-sm">
                                📝 주최자 결과 인증
                              </button>
                              
                              {vol.status !== "COMPLETED" && isAdminUser && (
                                <button onClick={() => handleCompleteVolunteer(vol.id, vol.activity_type === "OFFICIAL")} className="bg-orange-600 text-white text-xs font-bold px-3 py-2 rounded hover:bg-orange-700 transition shadow-sm">
                                  마감 및 포인트 일괄 지급
                                </button>
                              )}
                            </div>
                          </div>

                          {certifyingVolId === vol.id && (
                            <form onSubmit={(e) => handleSubmitCert(e, vol.id)} className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                              <p className="text-sm font-bold text-blue-700 mb-2">※ 주최자 권한으로 활동 결과를 보고합니다. 관리자 승인 시 포인트가 지급됩니다.</p>
                              <div><label className="block text-sm font-semibold mb-1">결과 사진 업로드</label><input type="file" accept="image/*" onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)} className="w-full text-sm bg-white border p-2 rounded cursor-pointer" /></div>
                              <div><label className="block text-sm font-semibold mb-1">완료 보고 내용</label><textarea required value={certContent} onChange={e => setCertContent(e.target.value)} placeholder="활동이 어떻게 마무리되었는지 적어주세요." className="w-full border p-2 rounded-md text-sm" rows={3} /></div>
                              <div className="flex justify-end gap-2"><button type="button" onClick={() => setCertifyingVolId(null)} className="px-4 py-2 bg-gray-200 rounded text-sm font-bold">취소</button><button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded text-sm font-bold">보고서 제출</button></div>
                            </form>
                          )}
                        </div>
                      )
                    })}
                  </div>
                }
              </div>
            </div>
          )}

          {activeTab === "POINTS" && (
            myPoints.length === 0 ? <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">아직 적립/사용된 포인트가 없습니다.</p> :
            <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
              {myPoints.map((p, idx) => (
                <div key={p.id} className={`p-5 flex justify-between items-center ${idx !== myPoints.length - 1 ? 'border-b border-gray-100' : ''}`}>
                  <div><p className="font-bold text-gray-800">{p.description}</p><p className="text-xs text-gray-400 mt-1">{new Date(p.created_at + 'Z').toLocaleString('ko-KR')}</p></div>
                  <span className={`font-extrabold text-lg ${p.amount > 0 ? 'text-blue-600' : 'text-red-500'}`}>{p.amount > 0 ? '+' : ''}{p.amount} P</span>
                </div>
              ))}
            </div>
          )}

          {activeTab === "COUPONS" && (
            myCoupons.length === 0 ? <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">교환한 쿠폰이 없습니다. 상점에서 포인트로 쿠폰을 교환해보세요!</p> :
            <div className="grid gap-4 sm:grid-cols-2">
              {myCoupons.map(coupon => (
                <div key={coupon.id} className={`bg-white p-5 rounded-xl shadow-sm border flex gap-4 ${coupon.is_used ? 'opacity-50' : 'border-pink-200 hover:shadow-md transition'}`}>
                  <div className="w-16 h-16 bg-pink-50 rounded-lg flex items-center justify-center text-2xl shrink-0">🎁</div>
                  <div className="flex-1">
                    <div className="flex justify-between items-start mb-1">
                      <h3 className="font-bold text-gray-900 line-clamp-1">{coupon.name}</h3>
                      {coupon.is_used ? <span className="text-xs bg-gray-200 text-gray-600 px-2 py-1 rounded whitespace-nowrap ml-2">사용완료</span> : <span className="text-xs bg-pink-100 text-pink-600 px-2 py-1 rounded font-bold whitespace-nowrap ml-2">미사용</span>}
                    </div>
                    <p className="text-sm text-gray-500 mb-2 line-clamp-2">{coupon.description}</p>
                    <p className="text-xs text-gray-400">발급일: {new Date(coupon.created_at + 'Z').toLocaleDateString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "ADMIN_CERTS" && (
            adminCerts.length === 0 ? <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">승인 대기 중인 인증이 없습니다.</p> :
            <div className="grid gap-4">
              {adminCerts.map(cert => (
                <div key={cert.cert_id} className="bg-white p-5 rounded-xl shadow-sm border border-red-200 flex flex-col md:flex-row gap-4">
                  {cert.image_url ? <img src={`${process.env.NEXT_PUBLIC_API_URL}${cert.image_url}`} onClick={() => setPreviewImg(`${process.env.NEXT_PUBLIC_API_URL}${cert.image_url}`)} className="w-full md:w-32 md:h-32 object-cover rounded-lg border cursor-pointer hover:opacity-80 transition" /> : <div className="w-full md:w-32 md:h-32 bg-gray-100 rounded-lg flex items-center justify-center text-xs text-gray-400 border">사진 없음</div>}
                  <div className="flex-1 flex flex-col justify-between">
                    <div><p className="text-xs text-gray-500 font-bold">[{cert.user_email}] 님의 인증 요청</p><h3 className="font-bold text-gray-900 mt-1">{cert.volunteer_title}</h3><p className="text-sm text-gray-700 mt-2 bg-gray-50 p-2 rounded border">"{cert.content}"</p><p className="text-xs text-gray-400 mt-2">{new Date(cert.created_at + 'Z').toLocaleString('ko-KR')}</p></div>
                    <div className="mt-4 flex gap-2 justify-end">
                      <button onClick={() => handleReject(cert.cert_id)} className="bg-red-50 text-red-600 border border-red-200 px-4 py-2 rounded-md text-sm font-bold hover:bg-red-100">반려하기</button>
                      <button onClick={() => handleApprove(cert.cert_id)} className="bg-indigo-600 text-white px-6 py-2 rounded-md text-sm font-bold hover:bg-indigo-700">승인하기 (포인트 지급)</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "FOLLOWED_ISSUES" && (
            myFollowedIssues.length === 0 ? <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">아직 팔로우한 관심 이슈가 없습니다.</p> :
            <div className="grid gap-4 sm:grid-cols-2">
              {myFollowedIssues.map(issue => (
                <Link key={issue.id} href={`/posts/${issue.id}`} className="bg-white p-5 rounded-xl shadow-sm border border-gray-200 hover:border-yellow-400 hover:shadow-md transition block group">
                  <div className="flex justify-between items-start mb-3">
                    <span className="text-lg group-hover:scale-110 transition-transform">⭐</span>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded flex-shrink-0 ${issue.issue_status === 'RESOLVED' ? 'bg-green-100 text-green-700' : issue.issue_status === 'PARTICIPATING' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>{issue.issue_status === 'RESOLVED' ? '✅ 해결됨' : issue.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}</span>
                  </div>
                  <h3 className="font-bold text-gray-900 truncate mb-1 group-hover:text-yellow-600 transition-colors">{issue.title}</h3>
                  <p className="text-xs text-gray-400 mt-2">등록일: {new Date(issue.created_at + 'Z').toLocaleDateString()}</p>
                </Link>
              ))}
            </div>
          )}

          {activeTab === "POSTS" && (
            <div className="bg-white rounded-xl shadow-sm border p-6">
              <div className="flex gap-4 border-b border-gray-100 pb-3 mb-4">
                <button onClick={() => setPostSubTab("POSTS")} className={`font-bold transition ${postSubTab === "POSTS" ? "text-purple-600" : "text-gray-400 hover:text-gray-600"}`}>내가 쓴 글</button>
                <button onClick={() => setPostSubTab("COMMENTS")} className={`font-bold transition ${postSubTab === "COMMENTS" ? "text-purple-600" : "text-gray-400 hover:text-gray-600"}`}>내가 쓴 댓글</button>
              </div>

              {postSubTab === "POSTS" && (
                myPosts.length === 0 ? <p className="text-gray-500 text-center py-8">작성한 글이 없습니다.</p> :
                <ul className="space-y-3">
                  {myPosts.map(post => (
                    <li key={post.id} className="p-4 border rounded-lg hover:border-purple-300 hover:shadow-sm transition cursor-pointer" onClick={() => router.push(`/posts/${post.id}`)}>
                      <div className="flex gap-2 items-center mb-1">{post.category && <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{post.category}</span>}<h4 className="font-bold text-gray-800 line-clamp-1">{post.title}</h4></div>
                      <p className="text-xs text-gray-400">{new Date(post.created_at + 'Z').toLocaleString('ko-KR')}</p>
                    </li>
                  ))}
                </ul>
              )}

              {postSubTab === "COMMENTS" && (
                myComments.length === 0 ? <p className="text-gray-500 text-center py-8">작성한 댓글이 없습니다.</p> :
                <ul className="space-y-3">
                  {myComments.map(comment => (
                    <li key={comment.id} className="p-4 border rounded-lg hover:border-purple-300 hover:shadow-sm transition cursor-pointer" onClick={() => router.push(`/posts/${comment.post_id}`)}>
                      <p className="text-sm text-gray-800 line-clamp-2 mb-2">"{comment.content}"</p>
                      <div className="flex justify-between items-center text-xs"><span className="text-gray-500 truncate mr-2">원문: {comment.post_title}</span><span className="text-gray-400 shrink-0">{new Date(comment.created_at + 'Z').toLocaleString('ko-KR')}</span></div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}