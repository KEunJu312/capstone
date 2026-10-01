"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useToast } from '@/app/components/ToastContext';

interface Notification {
  id: number;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export default function NotificationsPage() {
  const router = useRouter();
  const { showToast } = useToast();
  
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  const getNotiStyle = (message: string) => {
    if (message.includes("댓글")) return { icon: "💬", bg: "bg-blue-50 text-blue-700", border: "border-blue-100" };
    if (message.includes("공감")) return { icon: "❤", bg: "bg-pink-50 text-pink-700", border: "border-pink-100" };
    if (message.includes("삭제")) return { icon: "🗑️", bg: "bg-red-50 text-red-700", border: "border-red-100" };
    if (message.includes("신고") || message.includes("반려")) return { icon: "🚨", bg: "bg-orange-50 text-orange-700", border: "border-orange-100" };
    if (message.includes("상태가")) return { icon: "📢", bg: "bg-purple-50 text-purple-700", border: "border-purple-100" };
    if (message.includes("포인트") || message.includes("지급")) return { icon: "🎁", bg: "bg-green-50 text-green-700", border: "border-green-100" };
    return { icon: "🔔", bg: "bg-gray-100 text-gray-700", border: "border-gray-200" };
  };

  const fetchNotifications = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      showToast("로그인이 필요합니다.", "info");
      router.push("/login");
      return;
    }

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(await res.json());
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [router, showToast]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // 🌟 클릭 시 무한 로딩 버그 보정 및 즉시 이동
  const handleNotificationClick = async (noti: Notification) => {
    const token = localStorage.getItem("token");
    if (!token) return;

    if (!noti.is_read) {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications/${noti.id}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` }
      });
    }

    // 백엔드에서 잘못 생성된 주소(/posts/123)를 올바른 프론트 주소(/posts/detail?id=123)로 보정
    let targetLink = noti.link;
    if (targetLink && targetLink.match(/^\/posts\/\d+$/)) {
      const id = targetLink.split("/").pop();
      targetLink = `/posts/detail?id=${id}`;
    }

    // 유효한 링크면 해당 페이지로 이동, 지워진 글이거나 없는 링크면 현재 페이지에서 새로고침만 수행
    if (targetLink && targetLink !== "/") {
      router.push(targetLink);
    } else {
      fetchNotifications();
      showToast("게시글이 삭제되었거나 이동할 수 없는 알림입니다.", "info");
    }
  };

  if (loading) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
      <p className="text-gray-500 font-bold">알림 내역을 불러오는 중입니다...</p>
    </div>
  );

  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800">
      <main className="max-w-[800px] mx-auto p-4 sm:p-6 mt-6 space-y-6">
        <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-sm border border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-black text-gray-900 flex items-center gap-2">
              <span className="text-3xl">🔔</span> 내 알림 보관함
            </h2>
            <p className="text-sm text-gray-500 mt-1 font-medium">나의 활동과 관련된 모든 소식을 확인해 보세요.</p>
          </div>
          <div className="bg-blue-50 px-4 py-2.5 rounded-xl border border-blue-100">
            <span className="text-sm font-bold text-blue-800">
              안 읽은 알림 <strong className="text-blue-600 text-lg ml-1">{unreadCount}</strong>개
            </span>
          </div>
        </div>

        <section className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden min-h-[400px]">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-32 text-center opacity-60">
              <span className="text-6xl mb-4">📭</span>
              <p className="text-lg font-extrabold text-gray-800 mb-1">도착한 새로운 알림이 없습니다.</p>
              <p className="text-sm font-medium text-gray-500">동네 소식을 남기고 이웃들과 소통해 보세요!</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {notifications.map((noti) => {
                const style = getNotiStyle(noti.message);
                return (
                  <div 
                    key={noti.id}
                    onClick={() => handleNotificationClick(noti)}
                    className={`p-5 sm:p-6 cursor-pointer transition-all flex flex-col sm:flex-row gap-4 sm:items-center hover:bg-gray-50 group ${noti.is_read ? 'bg-white opacity-70' : 'bg-blue-50/20'}`}
                  >
                    <div className="flex items-start gap-4 flex-1 min-w-0">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-xl shadow-sm border ${style.bg} ${style.border} group-hover:scale-105 transition-transform`}>
                        {style.icon}
                      </div>
                      <div className="flex-1 min-w-0 pt-1">
                        <div className="flex items-center gap-2 mb-1.5">
                          {!noti.is_read && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0"></span>}
                          <p className={`text-[15px] leading-relaxed line-clamp-2 ${noti.is_read ? 'text-gray-600 font-medium' : 'text-gray-900 font-extrabold'}`}>
                            {noti.message}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-gray-400">
                          {new Date(noti.created_at + 'Z').toLocaleString('ko-KR')}
                        </span>
                      </div>
                    </div>
                    <div className="hidden sm:flex shrink-0 w-8 h-8 rounded-full items-center justify-center bg-white border border-gray-100 shadow-sm group-hover:border-blue-200 transition-colors">
                      <span className={`text-sm font-bold ${noti.is_read ? 'text-gray-300' : 'text-blue-500'}`}>➔</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}