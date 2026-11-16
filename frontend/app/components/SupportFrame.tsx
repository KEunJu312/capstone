import type { ReactNode } from "react";
import ServiceTitle from "./ServiceTitle";
import BackButton from "./BackButton";

export default function SupportFrame({ title, children, backHref = "/support", onBack }: { title: string; children: ReactNode; backHref?: string; onBack?: () => void }) {
  return <main className="ui-page support-page"><BackButton href={backHref} onBack={onBack} /><header className="board-heading my-6"><ServiceTitle icon="note" mascot={false}>{title}</ServiceTitle></header>{children}</main>;
}
