import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: { tsconfigPath: "tsconfig.build.json" },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  allowedDevOrigins: ["32.237.53.49"],
};

export default nextConfig;
