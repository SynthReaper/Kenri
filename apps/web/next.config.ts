import type { NextConfig } from "next";

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");

const nextConfig: NextConfig = {
  // ADR-0001: static export only, zero server runtime.
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  ...(process.env.NODE_ENV === "development" &&
  supabaseUrl &&
  /^https:\/\/[a-z0-9]{20}\.supabase\.co$/i.test(supabaseUrl)
    ? {
        async rewrites() {
          return [
            {
              source: "/workspace-api/:path*",
              destination: `${supabaseUrl}/:path*`,
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
