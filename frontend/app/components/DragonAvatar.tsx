"use client";

import Image from "next/image";
import { dragonStages } from "./DragonProvider";

export const dragonActivities = [
  { name: "look", duration: 3200 }, { name: "walk", duration: 4200 },
  { name: "wave", duration: 2600 }, { name: "rest", duration: 2400 },
  { name: "sleep", duration: 5200 }, { name: "walk", duration: 4200 },
  { name: "joy", duration: 2400 },
] as const;
export type DragonActivity = typeof dragonActivities[number]["name"];

export default function DragonAvatar({ stageIndex, activity }: { stageIndex: number; activity: DragonActivity }) {
  const stage = dragonStages[stageIndex];
  const pose = activity === "walk" ? "walk-a" : activity === "rest" ? "look" : activity;
  const walking = stageIndex === 2 ? "stride-" : stageIndex === 3 ? "tail-" : "";
  const src = stageIndex === 0 ? stage.image : `/mascot/motions/${stage.motion}-${pose}-${activity === "walk" ? walking : ""}framed.webp`;
  return <span className={`dragon-avatar dragon-do-${stageIndex === 0 ? "egg" : activity}`} data-stage={stage.motion} aria-hidden="true">
    <Image className={`dragon-motion dragon-${stage.motion}`} src={src} alt="" width={120} height={120} sizes="120px" draggable={false} />
    {stageIndex > 0 && activity === "walk" && <Image className="dragon-motion dragon-walk-frame" src={`/mascot/motions/${stage.motion}-walk-b-${walking}framed.webp`} alt="" width={120} height={120} sizes="120px" draggable={false} />}
  </span>;
}
