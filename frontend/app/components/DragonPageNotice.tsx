"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import ServiceIcon from "./ServiceIcon";

const pages = {
  posts: { icon: "article", label: "동네 소식" },
  volunteers: { icon: "user_group", label: "지역 참여" },
  missions: { icon: "list_check", label: "데일리 미션" },
  shop: { icon: "market_check", label: "포인트 상점" },
  messages: { icon: "mail", label: "쪽지" },
  notifications: { icon: "alert", label: "알림" },
  mypage: { icon: "profile", label: "마이페이지" },
} as const;

function PageBubble({ page, suppressed }: { page: typeof pages[keyof typeof pages]; suppressed: boolean }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    let remaining = 5000, started: number | null = null, timer: number | undefined;
    const sync = () => {
      window.clearTimeout(timer);
      if (started !== null) remaining -= performance.now() - started;
      started = document.hidden ? null : performance.now();
      if (started !== null) timer = window.setTimeout(() => setExpired(true), Math.max(0, remaining));
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", sync); };
  }, []);

  if (expired || suppressed) return null;
  return <span className="dragon-notice dragon-page-notice" role="img" aria-label={`${page.label} 안내`}>
    <ServiceIcon name={page.icon} />
  </span>;
}

export default function DragonPageNotice({ suppressed }: { suppressed: boolean }) {
  const pathname = usePathname();
  const page = pages[pathname.split("/")[1] as keyof typeof pages];
  return page ? <PageBubble key={pathname} page={page} suppressed={suppressed} /> : null;
}
