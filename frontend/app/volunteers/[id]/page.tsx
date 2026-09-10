"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";

interface Volunteer {
  id: number;
  title: string;
  content: string;
  location: string;
  capacity: number;
  activity_type: string;
  reward_point: number;
  status: string;
  start_date: string;
  end_date: string;
  user_id: number;
  created_at: string;
}

interface Certification {
  id: number;
  volunteer_id: number;
  user_id: number;
  content: string;
  status: string;
  created_at: string;
}

export default function VolunteerDetailPage() {
  const router = useRouter();
  const params = useParams();
  const volunteerId = params.id;

  const [volunteer, setVolunteer] = useState<Volunteer | null>(null);
  const [appCount, setAppCount] = useState(0);
  const [isApplied, setIsApplied] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | 0>(0);
  const [isAdmin, setIsAdmin] = useState(false);

  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [certContent, setCertContent] = useState("");

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", content: "", location: "", capacity: 0, start_date: "", end_date: "" });

  const fetchData = useCallback(async (userId: number) => {
    try {
      const volRes = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}`);
      if (!volRes.ok) throw new Error("활동을 찾을 수 없습니다.");
      const volData = await volRes.json();
      setVolunteer(volData);
      
      // 수정 폼에 데이터 넣기 (YYYY-MM-DD 포맷 맞추기)
      setEditForm({ 
        title: volData.title, content: volData.content, location: volData.location, capacity: volData.capacity,
        start_date: volData.start_date.split('T')[0], end_date: volData.end_date.split('T')[0]
      });

      const statusRes = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/status?user_id=${userId}`);
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        setAppCount(statusData.app_count);
        setIsApplied(statusData.is_applied);
      }

      const token = localStorage.getItem("token");
      if (token) {
        const certRes = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/certifications`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (certRes.ok) setCertifications(await certRes.json());
      }
    } catch (err: any) {
      alert(err.message);
      router.push("/volunteers");
    }
  }, [volunteerId, router]);

  useEffect(() => {
    if (!volunteerId) return;
    let userId = 0;
    const token = localStorage.getItem("token");
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = Number(payload.sub);
        setCurrentUserId(userId);
        setIsAdmin(userId === 1);
      } catch (e) { console.error(e); }
    }
    fetchData(userId);
  }, [volunteerId, fetchData]);

  const handleApply = async () => {
    const token = localStorage.getItem("token");
    if (!token) return alert("로그인이 필요합니다.");
    if (!confirm("이 활동에 참여 신청하시겠습니까?")) return;

    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/apply`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok) {
      alert("신청이 완료되었습니다!");
      fetchData(currentUserId);
    } else {
      const errorData = await res.json();
      alert(errorData.detail || "신청에 실패했습니다.");
    }
  };

  const handleDelete = async () => {
    if (!confirm("정말 이 활동을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok || res.status === 204) {
      alert("삭제되었습니다.");
      router.push("/volunteers");
    }
  };

  const handleUpdate = async () => {
    if (new Date(editForm.start_date) > new Date(editForm.end_date)) return alert("종료일이 시작일보다 빠를 수 없습니다.");
    
    const token = localStorage.getItem("token");
    const payload = {
      ...editForm,
      start_date: new Date(`${editForm.start_date}T00:00:00`).toISOString(),
      end_date: new Date(`${editForm.end_date}T23:59:59`).toISOString()
    };

    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      alert("수정되었습니다.");
      setIsEditing(false);
      fetchData(currentUserId);
    } else {
      alert("수정에 실패했습니다.");
    }
  };

  const handleCertify = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/certifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ content: certContent })
    });
    if (res.ok) {
      alert("인증이 완료되었습니다.");
      setCertContent("");
      fetchData(currentUserId);
    }
  };

  const handleApprove = async (certId: number) => {
    if (!confirm("해당 인증을 승인하고 포인트를 지급하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/volunteers/certifications/${certId}/approve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      alert("승인 완료되었습니다!");
      fetchData(currentUserId);
    }
  };

  if (!volunteer) return <div className="p-8 text-center">로딩 중...</div>;

  const isAuthor = currentUserId === volunteer.user_id;
  const isFull = appCount >= volunteer.capacity;
  const isOfficial = volunteer.activity_type === "OFFICIAL";
  const myCertification = certifications.find(c => c.user_id === currentUserId);

  // 시간 및 상태 계산
  const now = new Date();
  const start = new Date(volunteer.start_date + 'Z');
  const end = new Date(volunteer.end_date + 'Z');
  
  let statusText = "모집중";
  let statusClass = "bg-green-100 text-green-800";
  let canApply = true;

  if (volunteer.status === "COMPLETED" || now > end) {
    statusText = "활동 종료";
    statusClass = "bg-gray-200 text-gray-500";
    canApply = false;
  } else if (now < start) {
    statusText = "모집 예정";
    statusClass = "bg-blue-100 text-blue-800";
    canApply = false;
  } else if (isFull) {
    statusText = "정원 마감";
    statusClass = "bg-red-100 text-red-800";
    canApply = false;
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      <header className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-4">
          <Link href="/volunteers" className="text-gray-500 hover:text-gray-800">← 목록으로</Link>
          <h1 className="text-lg font-bold text-green-600">지역 참여 상세</h1>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 mt-6 space-y-6">
        <article className={`bg-white p-8 rounded-xl shadow-sm border ${isOfficial ? 'border-yellow-200' : 'border-green-100'}`}>
          <div className="flex justify-between items-start mb-6">
            <div className="flex gap-2">
              {isOfficial ? (
                <span className="bg-yellow-400 text-yellow-900 text-sm font-extrabold px-3 py-1 rounded">공식 활동</span>
              ) : (
                <span className="bg-gray-100 text-gray-700 text-sm font-bold px-3 py-1 rounded">주민 제안 활동</span>
              )}
              <span className={`text-sm font-bold px-3 py-1 rounded ${statusClass}`}>
                {statusText}
              </span>
            </div>
            
            {(isAuthor || isAdmin) && (
              <div className="flex gap-2">
                {isEditing ? (
                  <>
                    <button onClick={handleUpdate} className="text-sm bg-blue-50 text-blue-600 border border-blue-200 px-3 py-1.5 rounded-md hover:bg-blue-100">저장</button>
                    <button onClick={() => setIsEditing(false)} className="text-sm bg-gray-50 text-gray-600 border border-gray-200 px-3 py-1.5 rounded-md hover:bg-gray-100">취소</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setIsEditing(true)} className="text-sm bg-gray-50 text-gray-600 border border-gray-200 px-3 py-1.5 rounded-md hover:bg-gray-100">수정</button>
                    <button onClick={handleDelete} className="text-sm bg-red-50 text-red-600 border border-red-200 px-3 py-1.5 rounded-md hover:bg-red-100">삭제</button>
                  </>
                )}
              </div>
            )}
          </div>
          
          {isEditing ? (
            <input type="text" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className="w-full text-2xl font-bold border rounded-md px-3 py-2 mb-4" />
          ) : (
            <h1 className="text-2xl font-bold text-gray-900 mb-4">{volunteer.title}</h1>
          )}
          
          <div className="bg-gray-50 p-4 rounded-lg mb-6 space-y-2 text-sm text-gray-700">
            <div className="flex justify-between border-b pb-2 items-center">
              <span className="text-gray-500">📅 모집 기간</span> 
              {isEditing ? (
                <div className="flex gap-2">
                  <input 
                    type="date" 
                    value={editForm.start_date} 
                    onChange={e => setEditForm({...editForm, start_date: e.target.value})} 
                    className="border rounded px-2 py-1 text-xs" 
                  />
                  <span>~</span>
                  <input 
                    type="date" 
                    value={editForm.end_date} 
                    onChange={e => setEditForm({...editForm, end_date: e.target.value})} 
                    className="border rounded px-2 py-1 text-xs" 
                  />
                </div>
              ) : (
                <span className="font-semibold">{start.toLocaleDateString()} ~ {end.toLocaleDateString()}</span>
              )}
            </div>
            <p className="flex justify-between border-b pb-2 pt-2 items-center">
              <span className="text-gray-500">📍 활동 장소</span> 
              {isEditing ? (
                <input type="text" value={editForm.location} onChange={e => setEditForm({...editForm, location: e.target.value})} className="border rounded-md px-2 py-1 text-right w-1/2" />
              ) : (
                <span className="font-semibold">{volunteer.location}</span>
              )}
            </p>
            <p className="flex justify-between border-b pb-2 pt-2 items-center">
              <span className="text-gray-500">👥 모집 인원</span> 
              {isEditing ? (
                <input type="number" value={editForm.capacity} onChange={e => setEditForm({...editForm, capacity: Number(e.target.value)})} className="border rounded-md px-2 py-1 text-right w-24" />
              ) : (
                <span className="font-semibold">{appCount}명 / {volunteer.capacity}명 {isFull && <span className="text-red-500 text-xs ml-1">(정원 초과)</span>}</span>
              )}
            </p>
            <p className="flex justify-between pt-2">
              <span className="text-gray-500">🎁 참여 혜택</span> 
              <span className={`font-semibold ${isOfficial ? 'text-yellow-600' : 'text-gray-500'}`}>
                {isOfficial ? `${volunteer.reward_point} P 지급` : '포인트 없음 (자율 참여)'}
              </span>
            </p>
          </div>

          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[150px]">
            {isEditing ? (
              <textarea rows={6} value={editForm.content} onChange={e => setEditForm({...editForm, content: e.target.value})} className="w-full border rounded-md px-3 py-2" />
            ) : (
              volunteer.content
            )}
          </div>
        </article>

        {isApplied && !isAdmin && (
          <div className="bg-white p-6 rounded-xl shadow-sm border border-green-200">
            <h3 className="font-bold text-lg text-green-700 mb-4">📸 활동 인증하기</h3>
            {myCertification ? (
              <div className="p-4 bg-gray-50 rounded-lg text-center">
                <p className="text-gray-600 mb-2">"{myCertification.content}"</p>
                <span className={`inline-block px-3 py-1 rounded text-sm font-bold ${myCertification.status === 'APPROVED' ? 'bg-blue-100 text-blue-700' : 'bg-yellow-100 text-yellow-700'}`}>
                  {myCertification.status === 'APPROVED' ? '승인 완료 (포인트 지급됨)' : '관리자 승인 대기중'}
                </span>
              </div>
            ) : (
              <form onSubmit={handleCertify} className="space-y-4">
                <textarea required rows={3} placeholder="활동 소감이나 증빙 내용을 적어주세요." value={certContent} onChange={e => setCertContent(e.target.value)} className="w-full border rounded-md px-3 py-2 text-sm focus:ring-green-500" />
                <button type="submit" className="w-full bg-green-600 hover:bg-green-700 text-white py-2 rounded-lg font-bold">인증 제출하기</button>
              </form>
            )}
          </div>
        )}

        {isAdmin && certifications.length > 0 && (
          <div className="bg-white p-6 rounded-xl shadow-sm border border-yellow-200">
            <h3 className="font-bold text-lg text-yellow-800 mb-4">👑 참여자 인증 내역 관리</h3>
            <div className="space-y-3">
              {certifications.map(cert => (
                <div key={cert.id} className="p-4 bg-gray-50 rounded-lg flex justify-between items-center">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">유저 ID: {cert.user_id}</p>
                    <p className="text-sm font-medium">"{cert.content}"</p>
                  </div>
                  {cert.status === "PENDING" ? (
                    <button onClick={() => handleApprove(cert.id)} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded text-sm font-bold ml-4">
                      승인 (포인트 지급)
                    </button>
                  ) : (
                    <span className="text-sm text-blue-600 font-bold ml-4">승인 완료됨</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {!isAdmin && (
          <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex justify-between items-center sticky bottom-4">
            <div>
              <p className="text-sm font-semibold text-gray-800">현재 <span className="text-green-600">{appCount}명</span> 참여 중!</p>
            </div>
            <div className="flex gap-2">
              {currentUserId === 0 ? (
                <Link href="/login" className="bg-green-600 text-white px-6 py-3 rounded-lg font-bold text-sm">로그인 후 참여하기</Link>
              ) : isAuthor ? (
                <button disabled className="bg-gray-200 text-gray-500 px-6 py-3 rounded-lg font-bold text-sm">내가 등록한 활동</button>
              ) : isApplied ? (
                <button disabled className="bg-indigo-100 text-indigo-700 px-6 py-3 rounded-lg font-bold text-sm">✓ 참여 신청 완료</button>
              ) : !canApply ? (
                <button disabled className="bg-gray-300 text-gray-600 px-6 py-3 rounded-lg font-bold text-sm">{statusText}</button>
              ) : (
                <button onClick={handleApply} className="bg-green-600 hover:bg-green-700 text-white px-8 py-3 rounded-lg font-bold shadow-md">참여 신청하기</button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}