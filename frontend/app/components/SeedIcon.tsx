import Image from "next/image";

type IconName = "alert" | "mail" | "write" | "article" | "user_group" | "list_check" | "market_check" | "heart" | "star" | "trash" | "leaf" | "note" | "certification" | "profile" | "chatting";
const brandIcons: Partial<Record<IconName, string>> = {
  alert: "alert", mail: "mail", write: "write", chatting: "comment", article: "issue", heart: "like", user_group: "participation",
  list_check: "mission", market_check: "shop", profile: "profile", star: "scrab",
};

export default function SeedIcon({ name }: { name: IconName }) {
  const asset = brandIcons[name];
  if (asset) {
    return <span className="seed-icon seed-icon-brand" aria-hidden="true">
      <Image src={`/icons/moyeoyong/${asset}.png`} alt="" width={64} height={64} sizes="64px" />
    </span>;
  }
  return <span className="seed-icon" aria-hidden="true" style={{ maskImage: `url(/icons/seed/${name}.svg)` }} />;
}
