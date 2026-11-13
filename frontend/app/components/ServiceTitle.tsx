import type { ComponentProps, ReactNode } from "react";
import ServiceIcon from "./ServiceIcon";
import Image from "next/image";

const mascots: Partial<Record<ComponentProps<typeof ServiceIcon>["name"], string>> = {
  article: "discover", user_group: "participate", list_check: "proposal", market_check: "shop",
  mail: "mail", alert: "alert", profile: "wave", note: "proposal", certification: "proposal",
};

export default function ServiceTitle({ icon, children }: { icon: ComponentProps<typeof ServiceIcon>["name"]; children: ReactNode }) {
  const mascot = mascots[icon];
  return <h1 className="service-title"><span className="service-title-art" aria-hidden="true">{mascot ? <Image src={`/mascot/${mascot}.webp`} alt="" width={64} height={64} sizes="64px" /> : <ServiceIcon name={icon} />}</span><span>{children}</span></h1>;
}
