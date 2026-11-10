"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { browserFetch as fetch } from "../lib/browser-request";

export const dragonStages = [
  { threshold: 0, name: "신비한 용의 알", image: "/mascot/egg.webp", motion: "egg", desc: "승인된 참여로 함께 키워요. 쉬어도 모은 에너지는 줄어들지 않아요." },
  { threshold: 100, name: "깨어나는 아기 용", image: "/mascot/hatch.webp", motion: "hatch", desc: "알을 깨고 나온 아기 용과 함께해요." },
  { threshold: 500, name: "활기찬 꼬마 용", image: "/mascot/wave.webp", motion: "young", desc: "꼬마 용이 우리 동네를 응원하고 있어요." },
  { threshold: 2000, name: "늠름한 어른 용", image: "/mascot/celebrate.webp", motion: "adult", desc: "함께 모은 참여가 어른 용을 키웠어요." },
] as const;

export function dragonStageIndex(points: number) {
  return Math.max(0, dragonStages.findLastIndex(stage => points >= stage.threshold));
}

export function readDragonPreference(key: string) {
  try { return localStorage.getItem(`moyeoyong:dragon:${key}`); } catch { return null; }
}
export function saveDragonPreference(key: string, value: string) {
  try { localStorage.setItem(`moyeoyong:dragon:${key}`, value); } catch { /* Storage may be disabled; controls still work for this visit. */ }
}

export type DragonNotice = { id: number; kind: "comment" | "like" | "message" | "update" };
export function latestDragonNotice(rows: unknown): DragonNotice | null {
  if (!Array.isArray(rows)) return null;
  const latest = rows.filter(row => row && Number.isSafeInteger(row.id) && row.id > 0 && row.is_read === false && typeof row.message === "string")
    .reduce((last, row) => !last || row.id > last.id ? row : last, null);
  if (!latest) return null;
  // Existing notifications have no type; match server suffixes, never words in a resident's title.
  const kind = typeof latest.link === "string" && latest.link.startsWith("/messages?") ? "message"
    : /새 댓글이 달렸습니다\.$/.test(latest.message) ? "comment"
    : /공감했습니다\. ❤️$/.test(latest.message) ? "like" : "update";
  return { id: latest.id, kind };
}

export const DragonContext = createContext<{
  points: number | null; failed: boolean; visible: boolean; retry: () => void; show: () => void; hide: () => void;
  paused: boolean; motionClass: string; setPaused: (paused: boolean) => void;
  notice: DragonNotice | null; updateNotice: (rows: unknown) => void;
} | null>(null);

export function useDragon() {
  const state = useContext(DragonContext);
  if (!state) throw new Error("DragonProvider is required");
  return state;
}

export function DragonProvider({ children }: { children: React.ReactNode }) {
  const [points, setPoints] = useState<number | null>(null), [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false), [attempt, setAttempt] = useState(0);
  const [motion, setMotion] = useState<"auto" | "play" | "pause">("auto");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [notice, setNotice] = useState<DragonNotice | null>(null);
  const paused = motion === "pause" || (motion === "auto" && reducedMotion);
  const setPaused = useCallback((value: boolean) => { setMotion(value ? "pause" : "play"); saveDragonPreference("paused", String(value)); }, []);
  const updateNotice = useCallback((rows: unknown) => {
    const next = latestDragonNotice(rows);
    setNotice(previous => previous?.id === next?.id && previous?.kind === next?.kind ? previous : next);
  }, []);
  const show = useCallback(() => { setVisible(true); saveDragonPreference("hidden", "false"); }, []);
  const hide = useCallback(() => { setVisible(false); saveDragonPreference("hidden", "true"); }, []);

  useEffect(() => {
    // Hydrate once so a blocked storage write cannot undo this visit's hide choice on refresh.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(readDragonPreference("hidden") !== "true");
  }, []);

  useEffect(() => {
    const stored = readDragonPreference("paused");
    // Browser preferences are hydrated once; explicit play can override reduced motion.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMotion(stored === "true" ? "pause" : stored === "false" ? "play" : "auto");
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync(); media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let lastFetch = 0;
    async function load() {
      if (document.hidden || Date.now() - lastFetch < 60000) return;
      lastFetch = Date.now();
      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/community/dragon-status`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (!response.ok) throw new Error("Dragon unavailable");
        const data = await response.json();
        if (!Number.isFinite(data.current_dragon_point) || data.current_dragon_point < 0) throw new Error("Invalid energy");
        if (!controller.signal.aborted) { setPoints(data.current_dragon_point); setFailed(false); }
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }
    void load();
    document.addEventListener("visibilitychange", load);
    return () => { controller.abort(); document.removeEventListener("visibilitychange", load); };
  }, [attempt]);

  return <DragonContext.Provider value={{ points, failed, visible, show, hide, paused, setPaused,
    motionClass: paused ? "dragon-paused" : motion === "play" ? "dragon-playing" : "", notice, updateNotice,
    retry: () => { setFailed(false); setAttempt(value => value + 1); } }}>{children}</DragonContext.Provider>;
}
