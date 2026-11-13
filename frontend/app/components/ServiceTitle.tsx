import type { ComponentProps, ReactNode } from "react";
import ServiceIcon from "./ServiceIcon";

export default function ServiceTitle({ icon, children }: { icon: ComponentProps<typeof ServiceIcon>["name"]; children: ReactNode }) {
  return <h1 className="service-title"><span className={`home-service-icon home-service-${icon}`}><ServiceIcon name={icon} /></span><span>{children}</span></h1>;
}
