import type { ComponentProps, ReactNode } from "react";
import ServiceIcon from "./ServiceIcon";
import Image from "next/image";
import { UserRound } from "lucide-react";

const mascots: Partial<Record<ComponentProps<typeof ServiceIcon>["name"], string>> = {
  article: "adult-discover", user_group: "adult-participate", list_check: "adult-mission", market_check: "adult-shop",
  mail: "motions/adult-wave-framed", alert: "adult-participate", note: "proposal", certification: "proposal",
};

export function ServiceMascot({ icon, className = "service-title-art" }: { icon: ComponentProps<typeof ServiceIcon>["name"]; className?: string }) {
  const mascot = mascots[icon];
  return <span className={className} aria-hidden="true">{mascot ? <Image src={`/mascot/${mascot}.webp`} alt="" width={168} height={168} sizes="(min-width: 1360px) 168px, 56px" /> : icon === "profile" ? <UserRound className="ui-icon" strokeWidth={1.75} /> : <ServiceIcon name={icon} />}</span>;
}

export default function ServiceTitle({ icon, children, mascot = true }: { icon: ComponentProps<typeof ServiceIcon>["name"]; children: ReactNode; mascot?: boolean }) {
  return <h1 className="service-title">{mascot && <ServiceMascot icon={icon} />}<span>{children}</span></h1>;
}
