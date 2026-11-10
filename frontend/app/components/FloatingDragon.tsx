"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { dragonStageIndex, dragonStages, readDragonPreference, saveDragonPreference, useDragon } from "./DragonProvider";

type Position = { x: number; y: number };
export function boundedDragonPosition(position: Position, width: number, height: number, top = 8): Position {
  return { x: Math.max(8, Math.min(width - 152, Number.isFinite(position.x) ? position.x : width - 168)),
    y: Math.max(Math.min(top, Math.max(8, height - 200)), Math.min(height - 200, Number.isFinite(position.y) ? position.y : height - 216)) };
}

export default function FloatingDragon() {
  const { points, failed, visible, hide, paused, setPaused, motionClass, notice } = useDragon();
  const node = useRef<HTMLDivElement>(null), position = useRef<Position>({ x: NaN, y: NaN });
  const dragging = useRef<{ id: number; x: number; y: number } | null>(null);
  const shown = visible && points !== null && !failed;

  function move(next: Position, save = false) {
    const viewport = window.visualViewport;
    const headerBottom = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
    position.current = boundedDragonPosition(next, viewport?.width ?? innerWidth, viewport?.height ?? innerHeight, Math.max(8, headerBottom + 8));
    if (node.current) { node.current.style.left = `${position.current.x}px`; node.current.style.top = `${position.current.y}px`; }
    if (save) saveDragonPreference("position", JSON.stringify(position.current));
  }

  useEffect(() => {
    if (!shown) return;
    const stored = readDragonPreference("position");
    if (stored) { try { const value = JSON.parse(stored); if (value && typeof value.x === "number" && typeof value.y === "number") position.current = value; } catch { /* Ignore a damaged local preference. */ } }
    move(position.current);
    const resize = () => move(position.current);
    window.addEventListener("resize", resize); window.visualViewport?.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); window.visualViewport?.removeEventListener("resize", resize); dragging.current = null; };
  }, [shown]);

  if (!shown) return null;
  const stageIndex = dragonStageIndex(points), stage = dragonStages[stageIndex];
  const noticeText = notice ? { comment: "댓글이 달렸어요", like: "공감이 도착했어요", message: "쪽지가 왔어요", update: "새 알림이 있어요" }[notice.kind] : "";
  function dismiss() {
    hide();
    document.querySelector<HTMLButtonElement>("[data-show-dragon]")?.focus({ preventScroll: true });
  }
  return <div ref={node} className={`floating-dragon ${motionClass}`} role="region" aria-label="화면 마스코트">
    <div className="dragon-notice-slot" role="status" aria-live="polite" aria-atomic="true">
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
        dragging.current = { id: event.pointerId, x: event.clientX - position.current.x, y: event.clientY - position.current.y };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => { const drag = dragging.current; if (drag?.id === event.pointerId) move({ x: event.clientX - drag.x, y: event.clientY - drag.y }); }}
      onPointerUp={event => { if (dragging.current?.id === event.pointerId) { move(position.current, true); dragging.current = null; event.currentTarget.releasePointerCapture(event.pointerId); } }}
      onPointerCancel={() => { dragging.current = null; }} onLostPointerCapture={() => { dragging.current = null; }}
      onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); dismiss(); return; }
        if (event.key === "Home") { event.preventDefault(); move({ x: NaN, y: NaN }, true); return; }
        const delta = event.shiftKey ? 40 : 10;
        const directions: Record<string, Position> = { ArrowLeft: { x: -delta, y: 0 }, ArrowRight: { x: delta, y: 0 }, ArrowUp: { x: 0, y: -delta }, ArrowDown: { x: 0, y: delta } };
        const direction = directions[event.key];
        if (direction) { event.preventDefault(); move({ x: position.current.x + direction.x, y: position.current.y + direction.y }, true); }
      }}>
      <Image className={`dragon-motion dragon-${stage.motion}`} src={stage.image} alt="" width={104} height={104} sizes="104px" draggable={false} />
    </button>
    <p id="dragon-move-help" className="sr-only">끌어서 이동하거나 방향키를 누르세요. Home 키로 위치를 되돌리고 Escape 키로 숨깁니다. 홈의 마스코트를 누르면 다시 나타납니다.</p>
    <div className="dragon-controls">
      <button type="button" title={paused ? "움직임 재개" : "움직임 멈춤"} aria-label={paused ? "마스코트 움직임 재개" : "마스코트 움직임 멈춤"} aria-pressed={paused} onClick={() => setPaused(!paused)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{paused ? <path d="m8 5 11 7-11 7Z" /> : <path d="M8 5v14M16 5v14" />}</svg>
      </button>
      <button type="button" aria-label="마스코트 숨기기" onClick={dismiss}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
    </div>
  </div>;
}
