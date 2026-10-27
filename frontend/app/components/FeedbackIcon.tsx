export type FeedbackTone = "info" | "success" | "warning" | "error";
export default function FeedbackIcon({ tone = "info" }: { tone?: FeedbackTone }) {
  return <svg className="feedback-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    {tone === "success" ? <path d="m8 12 2.5 2.5L16 9" /> : tone === "info" ? <path d="M12 11v5m0-8h.01" /> : <path d="M12 7v6m0 3h.01" />}
  </svg>;
}
