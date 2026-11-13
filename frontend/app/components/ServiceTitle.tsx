import type { ComponentProps, ReactNode } from "react";
import ServiceIcon from "./ServiceIcon";
import Image from "next/image";

const mascots: Partial<Record<ComponentProps<typeof ServiceIcon>["name"], string>> = {
  article: "discover", user_group: "participate", list_check: "proposal", market_check: "shop",
  mail: "mail", alert: "alert", profile: "wave", note: "proposal", certification: "proposal",
};

export function ServiceMascot({ icon, className = "service-title-art" }: { icon: ComponentProps<typeof ServiceIcon>["name"]; className?: string }) {
  const mascot = mascots[icon];
  return <span className={className} aria-hidden="true">{mascot ? <Image src={`/mascot/${mascot}.webp`} alt="" width={168} height={168} sizes="(min-width: 1360px) 168px, 56px" /> : <ServiceIcon name={icon} />}</span>;
}

export default function ServiceTitle({ icon, children }: { icon: ComponentProps<typeof ServiceIcon>["name"]; children: ReactNode }) {
  return <h1 className="service-title"><ServiceMascot icon={icon} /><span>{children}</span></h1>;
}
