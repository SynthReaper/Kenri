import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ADR-0001: static export only, zero server runtime.
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
