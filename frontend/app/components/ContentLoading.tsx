export default function ContentLoading({ label = "내용을 불러오는 중입니다.", compact = false }: { label?: string; compact?: boolean }) {
  return <div className={`content-loading${compact ? " content-loading-compact" : ""}`} role="status">
    <span className="sr-only">{label}</span>
    {[0, 1, 2, 3].map(row => <div key={row} className="content-loading-row" aria-hidden="true"><i /><i /><i /></div>)}
  </div>;
}
