import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ADR-0001: static export only, zero server runtime.
  output: "export",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
