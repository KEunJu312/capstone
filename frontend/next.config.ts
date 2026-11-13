import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@astryxdesign/core", "@astryxdesign/theme-neutral", "@stylexjs/stylex", "intl-messageformat", "@formatjs/fast-memoize", "@formatjs/icu-messageformat-parser", "@formatjs/icu-skeleton-parser"],
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=()" },
      ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=15552000" }] : []),
    ] }];
  },
  typescript: { tsconfigPath: "tsconfig.build.json" },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  allowedDevOrigins: ["32.237.53.49"],
};

export default nextConfig;
