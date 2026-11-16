import { Bell, Mail, PenLine, Newspaper, Users, ListChecks, Store, Heart, Bookmark, Trash2, Leaf, FileText, BadgeCheck, UserRound, MessageCircle, PawPrint } from "lucide-react";
import Image from "next/image";

const icons = {
  alert: Bell, mail: Mail, write: PenLine, article: Newspaper, user_group: Users,
  list_check: ListChecks, market_check: Store, heart: Heart, star: Bookmark,
  trash: Trash2, leaf: Leaf, note: FileText, certification: BadgeCheck,
  profile: UserRound, chatting: MessageCircle, paw: PawPrint,
};
const brandIcons: Partial<Record<keyof typeof icons, string>> = {
  alert: "alert", mail: "mail", write: "write", chatting: "comment", article: "issue",
  heart: "like", user_group: "participation", list_check: "mission", market_check: "shop",
  profile: "profile-borderless", star: "scrab",
};

export default function ServiceIcon({ name, brand = true }: { name: keyof typeof icons; brand?: boolean }) {
  const asset = brand && brandIcons[name];
  if (asset) return <span className={`ui-icon ui-icon-brand${name === "profile" ? " ui-icon-profile" : ""}`} aria-hidden="true"><Image src={`/icons/moyeoyong/${asset}.png`} alt="" width={64} height={64} sizes="64px" /></span>;
  const Icon = icons[name];
  return <Icon className="ui-icon" aria-hidden="true" strokeWidth={1.75} />;
}
