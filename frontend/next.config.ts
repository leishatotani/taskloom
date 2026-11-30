import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // lean, self-contained server for Docker
  devIndicators: false, // hide the dev-only "N" badge
};

export default nextConfig;
