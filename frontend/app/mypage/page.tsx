"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface MyInfo { id: number; email: string; total_point: number; }
interface PointHistory { id: number; amount: number; description: string; created_at: string; }
interface MyApp { application_id: number; volunteer_id: number; title: string; status: string; cert_status: string | null; cert_id: number | null; cert_image_url: string | null; cert_content: string | null; start_date: string; end_date: string; }
interface AdminCert { cert_id: number; volunteer_id: number; volunteer_title: string; user_email: string; content: string; image_url: string | null; created_at: string; }

export default function MyPage() {
  const router = useRouter();
  const [myInfo, setMyInfo] = useState<MyInfo | null>(null);
  const [myPoints, setMyPoints] = useState<PointHistory[]>([]);
  const [myApps, setMyApps] = useState<MyApp[]>([]);
  const [adminCerts, setAdminCerts] = useState<AdminCert[]>([]);
  
  // 🌟 은주 님의 소통 내역을 담을 상태 추가
  const [activityData, setActivityData] = useState<any>(null);
  
  // 🌟 탭 종류에 "MY_ACTIVITY" 추가
  const [activeTab, setActiveTab] = useState<"POINTS" | "APPLICATIONS" | "ADMIN_CERTS" | "MY_ACTIVITY">("POINTS");

  const [certifyingVolId, setCertifyingVolId] = useState<number | null>(null);
  const [certContent, setCertContent] = useState("");
  const [certFile, setCertFile] = useState<File | null>(null);

  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const fetchMyData = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) { alert("로그인이 필요합니다."); return router.push("/login"); }
    const headers = { Authorization: `Bearer ${token}` };

    try {
      const infoRes = await fetch("http://127.0.0.1:8000/users/me", { headers });
      if (infoRes.ok) {
        const info = await infoRes.json();
        setMyInfo(info);
        
        fetch("http://127.0.0.1:8000/users/me/points", { headers }).then(res => res.json()).then(setMyPoints);
        
        // 🌟 은주 님의 소통 내역 데이터를 같이 불러옵니다.
        fetch("http://127.0.0.1:8000/posts/my/activity", { headers })
          .then(res => res.json())
          .then(setActivityData)
          .catch(console.error);
        
        if (info.id !== 1) {
          fetch("http://127.0.0.1:8000/users/me/applications", { headers }).then(res => res.json()).then(setMyApps);
        } else {
          setActiveTab("ADMIN_CERTS");
          fetch("http://127.0.0.1:8000/users/admin/certifications", { headers }).then(res => res.json()).then(setAdminCerts);
        }
      }
    } catch (err) { console.error(err); }
  }, [router]);

  useEffect(() => { fetchMyData(); }, [fetchMyData]);

  const handleSubmitCert = async (e: React.FormEvent, volunteerId: number) => {
    e.preventDefault();
    if (!certifyingVolId) return;
    
    const token = localStorage.getItem("token");
    const formData = new FormData();
    formData.append("content", certContent);
    if (certFile) formData.append("file", certFile);

    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/certifications`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: formData
    });

    if (res.ok) {
      alert("인증글과 사진이 성공적으로 등록되었습니다!");
      setCertifyingVolId(null); setCertContent(""); setCertFile(null);
      fetchMyData();
    } else {
      const err = await res.json(); alert(err.detail);
    }
  };

  const handleCancelApp = async (volunteerId: number) => {
    if (!confirm("정말 이 활동 신청을 취소하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/apply`, {
      method: "DELETE", headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      alert("취소되었습니다.");
      fetchMyData();
    } else {
      const err = await res.json(); alert(err.detail);
    }
  };

  const handleApprove = async (certId: number) => {
    if (!confirm("이 인증을 승인하고 포인트를 지급할까요?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/volunteers/certifications/${certId}/approve`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) { alert("승인 완료!"); fetchMyData(); }
  };

  const handleReject = async (certId: number) => {
    if (!confirm("정말 이 인증을 반려하시겠습니까? (유저가 재인증을 해야합니다)")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/volunteers/certifications/${certId}/reject`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) { alert("반려 처리되었습니다."); fetchMyData(); }
  };

  if (!myInfo) return <div className="p-8 text-center">로딩 중...</div>;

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
              {myInfo.id === 1 && <span className="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded">관리자</span>}
            </div>
            <p className="text-sm opacity-80 mt-1">{myInfo.email}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-medium opacity-90">사용 가능한 포인트</p>
            <p className="text-4xl font-extrabold mt-1">{(myInfo.total_point ?? 0).toLocaleString()} <span className="text-xl">P</span></p>
          </div>
        </section>

        <div className="flex gap-2 border-b border-gray-200 overflow-x-auto">
          {myInfo.id === 1 ? (
            <>
              <button onClick={() => setActiveTab("ADMIN_CERTS")} className={`px-4 py-2 font-semibold whitespace-nowrap ${activeTab === "ADMIN_CERTS" ? "border-b-2 border-red-600 text-red-600" : "text-gray-500"}`}>👑 전체 인증 승인 관리 <span className="bg-red-100 text-red-600 text-xs px-2 py-0.5 rounded-full ml-1">{adminCerts.length}</span></button>
              {/* 🌟 관리자도 소통 내역을 볼 수 있도록 추가 */}
              <button onClick={() => setActiveTab("MY_ACTIVITY")} className={`px-4 py-2 font-semibold whitespace-nowrap ${activeTab === "MY_ACTIVITY" ? "border-b-2 border-purple-600 text-purple-600" : "text-gray-500"}`}>나의 소통 내역</button>
            </>
          ) : (
            <>
              <button onClick={() => setActiveTab("POINTS")} className={`px-4 py-2 font-semibold whitespace-nowrap ${activeTab === "POINTS" ? "border-b-2 border-blue-600 text-blue-600" : "text-gray-500"}`}>포인트 적립 내역</button>
              <button onClick={() => setActiveTab("APPLICATIONS")} className={`px-4 py-2 font-semibold whitespace-nowrap ${activeTab === "APPLICATIONS" ? "border-b-2 border-green-600 text-green-600" : "text-gray-500"}`}>내 신청 내역</button>
              {/* 🌟 일반 유저의 소통 내역 탭 추가 */}
              <button onClick={() => setActiveTab("MY_ACTIVITY")} className={`px-4 py-2 font-semibold whitespace-nowrap ${activeTab === "MY_ACTIVITY" ? "border-b-2 border-purple-600 text-purple-600" : "text-gray-500"}`}>나의 소통 내역</button>
            </>
          )}
        </div>

        <section className="space-y-4">
          
          {/* 🌟 나의 소통 내역 탭 내용 렌더링 */}
          {activeTab === "MY_ACTIVITY" && activityData && (
            <div className="space-y-6">
              <section className="bg-white p-6 rounded-xl shadow-sm border flex justify-around text-center">
                <div>
                  <p className="text-sm text-gray-500 mb-1">내가 쓴 동네 이야기</p>
                  <p className="text-xl font-bold text-blue-600">{activityData.stats.general_count}개</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 mb-1">내가 제안한 생활 의견</p>
                  <p className="text-xl font-bold text-red-600">{activityData.stats.issue_count}개</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 mb-1">내가 남긴 댓글</p>
                  <p className="text-xl font-bold text-gray-800">{activityData.stats.comment_count}개</p>
                </div>
              </section>

              {activityData.issue_posts.length > 0 ? (
                <section className="space-y-3">
                  <h2 className="text-lg font-bold text-gray-800">🔥 나의 생활 의견</h2>
                  <div className="bg-white rounded-xl shadow-sm border overflow-hidden divide-y">
                    {activityData.issue_posts.map((post: any) => (
                      <Link href={`/posts/${post.id}`} key={post.id} className="block p-4 hover:bg-gray-50 transition">
                        <div className="flex justify-between items-center">
                          <h3 className="font-semibold text-gray-900 truncate">{post.title}</h3>
                          <span className="text-xs text-gray-500">{new Date(post.created_at + 'Z').toLocaleDateString()}</span>
                        </div>
                        <span className="text-xs mt-2 inline-block font-bold px-2 py-1 rounded bg-gray-100 text-gray-700">
                          {post.issue_status === 'RESOLVED' ? '✅ 해결됨' : post.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              ) : (
                <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">작성한 생활 의견이 없습니다.</p>
              )}
            </div>
          )}

          {/* 이하 팀원분의 기존 탭 렌더링 로직 유지 */}
          {activeTab === "POINTS" && (
            myPoints.length === 0 ? <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">아직 적립된 포인트가 없습니다.</p> :
            <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
              {myPoints.map((p, idx) => (
                <div key={p.id} className={`p-5 flex justify-between items-center ${idx !== myPoints.length - 1 ? 'border-b border-gray-100' : ''}`}>
                  <div><p className="font-bold text-gray-800">{p.description}</p><p className="text-xs text-gray-400 mt-1">{new Date(p.created_at + 'Z').toLocaleString('ko-KR')}</p></div>
                  <span className={`font-extrabold text-lg ${p.amount > 0 ? 'text-blue-600' : 'text-red-500'}`}>{p.amount > 0 ? '+' : ''}{p.amount} P</span>
                </div>
              ))}
            </div>
          )}

          {activeTab === "APPLICATIONS" && (
            myApps.length === 0 ? <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">신청한 활동이 없습니다.</p> :
            <div className="grid gap-4">
              {myApps.map(app => {
                const canCancel = new Date() <= new Date(app.end_date + 'Z');
                return (
                  <div key={app.application_id} className="bg-white p-5 rounded-xl shadow-sm border border-gray-200">
                    <div className="flex justify-between items-center">
                      <h3 className="font-bold text-lg">{app.title}</h3>
                      <div className="flex gap-2 items-center">
                        {app.cert_status === 'APPROVED' ? (
                          <span className="bg-blue-100 text-blue-700 text-xs font-bold px-3 py-1 rounded-full">인증 승인됨 (+포인트)</span>
                        ) : app.cert_status === 'PENDING' ? (
                          <span className="bg-yellow-100 text-yellow-700 text-xs font-bold px-3 py-1 rounded-full">승인 대기중</span>
                        ) : app.cert_status === 'REJECTED' ? (
                          <span className="bg-red-100 text-red-700 text-xs font-bold px-3 py-1 rounded-full border border-red-200">반려됨 (재인증 필요)</span>
                        ) : null}

                        {(!app.cert_status || app.cert_status === 'REJECTED') && (
                          <>
                            {canCancel && <button onClick={() => handleCancelApp(app.volunteer_id)} className="text-xs bg-gray-100 hover:bg-red-50 text-gray-600 hover:text-red-600 px-3 py-1.5 rounded-md border transition">신청 취소</button>}
                            <button onClick={() => setCertifyingVolId(certifyingVolId === app.volunteer_id ? null : app.volunteer_id)} className="bg-green-500 text-white text-sm font-bold px-4 py-1.5 rounded-md hover:bg-green-600">활동 인증하기</button>
                          </>
                        )}
                      </div>
                    </div>

                    {app.cert_status && app.cert_status !== 'REJECTED' && (
                      <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200 flex gap-4">
                        {app.cert_image_url && <img src={`http://127.0.0.1:8000${app.cert_image_url}`} onClick={() => setPreviewImg(`http://127.0.0.1:8000${app.cert_image_url}`)} className="w-20 h-20 object-cover rounded border cursor-pointer hover:opacity-80 transition" />}
                        <div><p className="text-xs text-gray-500 font-bold mb-1">내 인증 소감</p><p className="text-sm text-gray-700">"{app.cert_content}"</p></div>
                      </div>
                    )}

                    {certifyingVolId === app.volunteer_id && (!app.cert_status || app.cert_status === 'REJECTED') && (
                      <form onSubmit={(e) => handleSubmitCert(e, app.volunteer_id)} className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        {app.cert_status === 'REJECTED' && <p className="text-sm text-red-600 font-bold mb-2">※ 관리자에 의해 인증이 반려되었습니다. 사진과 내용을 다시 확인하고 제출해주세요.</p>}
                        <div><label className="block text-sm font-semibold mb-1">인증 사진 업로드</label><input type="file" accept="image/*" onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)} className="w-full text-sm bg-white border p-2 rounded cursor-pointer" /></div>
                        <div><label className="block text-sm font-semibold mb-1">활동 소감</label><textarea required value={certContent} onChange={e => setCertContent(e.target.value)} placeholder="활동 내용이나 소감을 적어주세요." className="w-full border p-2 rounded-md text-sm" rows={3} /></div>
                        <div className="flex justify-end gap-2"><button type="button" onClick={() => setCertifyingVolId(null)} className="px-4 py-2 bg-gray-200 rounded text-sm font-bold">취소</button><button type="submit" className="px-4 py-2 bg-green-600 text-white rounded text-sm font-bold">인증 제출</button></div>
                      </form>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {activeTab === "ADMIN_CERTS" && (
            adminCerts.length === 0 ? <p className="text-gray-500 text-center py-12 bg-white rounded-xl border">승인 대기 중인 인증이 없습니다.</p> :
            <div className="grid gap-4">
              {adminCerts.map(cert => (
                <div key={cert.cert_id} className="bg-white p-5 rounded-xl shadow-sm border border-red-200 flex flex-col md:flex-row gap-4">
                  {cert.image_url ? <img src={`http://127.0.0.1:8000${cert.image_url}`} onClick={() => setPreviewImg(`http://127.0.0.1:8000${cert.image_url}`)} className="w-full md:w-32 md:h-32 object-cover rounded-lg border cursor-pointer hover:opacity-80 transition" /> : <div className="w-full md:w-32 md:h-32 bg-gray-100 rounded-lg flex items-center justify-center text-xs text-gray-400 border">사진 없음</div>}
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
        </section>
      </main>
    </div>
  );
}