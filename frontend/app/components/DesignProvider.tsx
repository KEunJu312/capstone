"use client";

import Link from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import korean from "@astryxdesign/core/locales/ko-KR.generated.js";

export default function DesignProvider({ children }: { children: React.ReactNode }) {
  return <Theme theme={neutralTheme} mode="light"><InternationalizationProvider locale="ko-KR" messages={{ "ko-KR": korean }}><LinkProvider component={Link}>{children}</LinkProvider></InternationalizationProvider></Theme>;
}
