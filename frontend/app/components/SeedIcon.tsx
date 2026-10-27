export default function SeedIcon({ name }: { name: "article" | "user_group" | "list_check" | "market_check" | "heart" | "star" | "trash" | "leaf" | "note" | "certification" | "profile" | "chatting" }) {
  return <span className="seed-icon" aria-hidden="true" style={{ maskImage: `url(/icons/seed/${name}.svg)` }} />;
}
