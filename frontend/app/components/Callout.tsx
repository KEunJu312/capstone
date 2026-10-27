import type { ReactNode } from "react";
import FeedbackIcon, { type FeedbackTone } from "./FeedbackIcon";

export default function Callout({ children, title, tone = "info", action, className = "" }: { children: ReactNode; title?: string; tone?: FeedbackTone; action?: ReactNode; className?: string }) {
  return <aside className={`feedback-callout feedback-${tone} ${className}`} role={tone === "error" ? "alert" : "status"}>
    <FeedbackIcon tone={tone} /><div className="feedback-callout-content">{title && <strong>{title}</strong>}<div>{children}</div></div>{action && <div className="feedback-callout-action">{action}</div>}
  </aside>;
}
