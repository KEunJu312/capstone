"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { dragonStageIndex, dragonStages, readDragonPreference, saveDragonPreference, useDragon } from "./DragonProvider";
import DragonAvatar, { dragonActivities, type DragonActivity } from "./DragonAvatar";
import DragonPageNotice from "./DragonPageNotice";

type Position = { x: number; y: number };
export function boundedDragonPosition(position: Position, width: number, height: number, top = 8): Position {
  // Leave the bottom corner free for the fixed help button, including saved pet positions.
  return { x: Math.max(8, Math.min(width - 152, Number.isFinite(position.x) ? position.x : width - 168)),
    y: Math.max(Math.min(top, Math.max(8, height - 280)), Math.min(height - 280, Number.isFinite(position.y) ? position.y : height - 296)) };
}

export default function FloatingDragon() {
  const { points, visible, hide, paused, setPaused, motionClass, notice, appearance } = useDragon();
  const node = useRef<HTMLDivElement>(null), position = useRef<Position>({ x: NaN, y: NaN });
  const dragging = useRef<{ id: number; x: number; y: number; startX: number; startY: number } | null>(null);
  const shown = visible && points !== null;
  const unlockedStage = dragonStageIndex(points ?? 0);
  const stageIndex = Math.min(appearance ?? unlockedStage, unlockedStage);
  const [turn, setTurn] = useState(0), [reaction, setReaction] = useState<DragonActivity | null>(null);
  const [hovered, setHovered] = useState(false), [focused, setFocused] = useState(false), [away, setAway] = useState(false);
  const [lastNotice, setLastNotice] = useState(notice?.id);
  if (lastNotice !== notice?.id) { setLastNotice(notice?.id); if (notice) setReaction(notice.kind === "like" ? "joy" : "wave"); }
  const activity = reaction ?? dragonActivities[turn % dragonActivities.length].name;
  const stopped = paused || away;
  const bounds = useRef({ width: 320, height: 600, top: 8 });

  function measure() {
    const viewport = window.visualViewport;
    bounds.current = { width: viewport?.width ?? innerWidth, height: viewport?.height ?? innerHeight,
      top: Math.max(8, (document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0) + 8) };
  }

  function move(next: Position, save = false) {
    const { width, height, top } = bounds.current;
    position.current = boundedDragonPosition(next, width, height, top);
    if (node.current) { node.current.style.left = `${position.current.x}px`; node.current.style.top = `${position.current.y}px`; }
    if (save) saveDragonPreference("position", JSON.stringify(position.current));
  }

  useEffect(() => {
    if (!shown) return;
    const stored = readDragonPreference("position");
    if (stored) { try { const value = JSON.parse(stored); if (value && typeof value.x === "number" && typeof value.y === "number") position.current = value; } catch { /* Ignore a damaged local preference. */ } }
    measure(); move(position.current);
    const resize = () => { measure(); move(position.current); };
    window.addEventListener("resize", resize); window.visualViewport?.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); window.visualViewport?.removeEventListener("resize", resize); dragging.current = null; };
  }, [shown]);

  useEffect(() => {
    const sync = () => setAway(document.hidden);
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    if (!shown || stopped || stageIndex === 0) return;
    const timer = window.setTimeout(() => { setReaction(null); setTurn(value => value + 1); }, reaction ? 2600 : dragonActivities[turn % dragonActivities.length].duration);
    return () => window.clearTimeout(timer);
  }, [shown, stopped, stageIndex, turn, reaction]);

  useEffect(() => {
    if (!shown || stopped || stageIndex === 0 || activity !== "walk" || hovered || focused) return;
    if (node.current && getComputedStyle(node.current).visibility === "hidden") return;
    measure();
    const start = position.current.x, distance = stageIndex === 1 ? 42 : 76;
    const direction = turn % 2 ? -1 : 1;
    const target = boundedDragonPosition({ ...position.current, x: start + direction * distance }, bounds.current.width, bounds.current.height, bounds.current.top).x;
    let frame = 0, started = 0, cancelled = false;
    const walk = (time: number) => {
      if (cancelled || dragging.current) return;
      started ||= time;
      const progress = Math.min(1, (time - started) / 3400);
      move({ ...position.current, x: start + (target - start) * progress });
      if (progress < 1) frame = requestAnimationFrame(walk);
    };
    const stop = () => { cancelled = true; cancelAnimationFrame(frame); };
    frame = requestAnimationFrame(walk);
    document.addEventListener("focusin", stop);
    document.addEventListener("pointerdown", stop);
    return () => { stop(); document.removeEventListener("focusin", stop); document.removeEventListener("pointerdown", stop); };
  }, [shown, stopped, stageIndex, activity, turn, hovered, focused]);

  if (!shown) return null;
  const stage = dragonStages[stageIndex];
  const noticeText = notice ? { comment: "댓글이 달렸어요", like: "공감이 도착했어요", message: "쪽지가 왔어요", update: "새 알림이 있어요" }[notice.kind] : "";
  function dismiss() {
    hide();
    document.querySelector<HTMLButtonElement>("[data-show-dragon]")?.focus({ preventScroll: true });
  }
  return <div ref={node} className={`floating-dragon ${away ? "dragon-paused" : motionClass}`} data-activity={stageIndex === 0 ? "egg" : activity} data-facing={activity === "walk" && turn % 2 ? "left" : "right"} role="region" aria-label="화면 마스코트"
    onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div className="dragon-notice-slot" role="status" aria-live="polite" aria-atomic="true">
      <DragonPageNotice suppressed={Boolean(notice)} />
      {notice && <Link className="dragon-notice" href={notice.kind === "message" ? "/messages" : "/notifications"} aria-label={`${noticeText} · 확인`}>
        {stageIndex === 0 ? <svg data-notice-kind={notice.kind} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          {notice.kind === "comment" ? <path d="M20 11a8 8 0 0 1-8 8H5l-3 3V11a9 9 0 0 1 18 0Z M7 10h10M7 14h6" />
            : notice.kind === "like" ? <path fill="currentColor" stroke="none" d="M12 21 3.5 12.5C-3 6 7-2 12 5c5-7 15 1 8.5 7.5Z" />
            : notice.kind === "message" ? <path d="M3 5h18v14H3ZM3 6l9 7 9-7" />
            : <path d="M5 16h14l-2-3V9a5 5 0 0 0-10 0v4ZM10 20h4" />}
        </svg> : noticeText}
      </Link>}
    </div>
    <button className="dragon-handle" type="button" aria-label={`${stage.name} 이동`} aria-describedby="dragon-move-help"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        measure();
        dragging.current = { id: event.pointerId, x: event.clientX - position.current.x, y: event.clientY - position.current.y, startX: event.clientX, startY: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => { const drag = dragging.current; if (drag?.id === event.pointerId) move({ x: event.clientX - drag.x, y: event.clientY - drag.y }); }}
      onPointerUp={event => { const drag = dragging.current; if (drag?.id === event.pointerId) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) setReaction(activity === "wave" ? "joy" : "wave");
        move(position.current, true); dragging.current = null; event.currentTarget.releasePointerCapture(event.pointerId);
      } }}
      onPointerCancel={() => { dragging.current = null; }} onLostPointerCapture={() => { dragging.current = null; }}
      onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); dismiss(); return; }
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setReaction(activity === "wave" ? "joy" : "wave"); return; }
        if (event.key === "Home") { event.preventDefault(); move({ x: NaN, y: NaN }, true); return; }
        const delta = event.shiftKey ? 40 : 10;
        const directions: Record<string, Position> = { ArrowLeft: { x: -delta, y: 0 }, ArrowRight: { x: delta, y: 0 }, ArrowUp: { x: 0, y: -delta }, ArrowDown: { x: 0, y: delta } };
        const direction = directions[event.key];
        if (direction) { event.preventDefault(); move({ x: position.current.x + direction.x, y: position.current.y + direction.y }, true); }
      }}>
      <DragonAvatar stageIndex={stageIndex} activity={activity} />
    </button>
    <p id="dragon-move-help" className="sr-only">누르면 인사합니다. 끌거나 방향키로 이동합니다. Home 키로 위치를 되돌리고 Escape 키로 숨깁니다. 홈의 마스코트를 누르면 다시 나타납니다.</p>
    <div className="dragon-controls">
      <button type="button" title={paused ? "움직임 재개" : "움직임 멈춤"} aria-label={paused ? "마스코트 움직임 재개" : "마스코트 움직임 멈춤"} aria-pressed={paused} onClick={() => setPaused(!paused)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{paused ? <path d="m8 5 11 7-11 7Z" /> : <path d="M8 5v14M16 5v14" />}</svg>
      </button>
      <button type="button" aria-label="마스코트 숨기기" onClick={dismiss}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
    </div>
  </div>;
}
