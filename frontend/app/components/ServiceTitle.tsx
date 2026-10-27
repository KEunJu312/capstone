import type { ComponentProps, ReactNode } from "react";
import SeedIcon from "./SeedIcon";

export default function ServiceTitle({ icon, children }: { icon: ComponentProps<typeof SeedIcon>["name"]; children: ReactNode }) {
  return <h1 className="service-title"><span className={`home-service-icon home-service-${icon}`}><SeedIcon name={icon} /></span><span>{children}</span></h1>;
}
