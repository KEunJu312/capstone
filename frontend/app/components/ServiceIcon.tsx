import { Bell, Mail, PenLine, Newspaper, Users, ListChecks, Store, Heart, Bookmark, Trash2, Leaf, FileText, BadgeCheck, UserRound, MessageCircle, PawPrint } from "lucide-react";

const icons = {
  alert: Bell, mail: Mail, write: PenLine, article: Newspaper, user_group: Users,
  list_check: ListChecks, market_check: Store, heart: Heart, star: Bookmark,
  trash: Trash2, leaf: Leaf, note: FileText, certification: BadgeCheck,
  profile: UserRound, chatting: MessageCircle, paw: PawPrint,
};

export default function ServiceIcon({ name }: { name: keyof typeof icons }) {
  const Icon = icons[name];
  return <Icon className="ui-icon" aria-hidden="true" strokeWidth={1.75} />;
}
