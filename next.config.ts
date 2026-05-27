import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    const appSecurityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), payment=(self)",
      },
    ];

    return [
      {
        source: "/api/:path*",
        headers: [
          ...appSecurityHeaders,
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/dashboard/:path*",
        headers: appSecurityHeaders,
      },
      {
        source: "/reports/:path*",
        headers: appSecurityHeaders,
      },
      {
        source: "/simulations/:path*",
        headers: appSecurityHeaders,
      },
      {
        source: "/state-compare/:path*",
        headers: appSecurityHeaders,
      },
      {
        source: "/payments/:path*",
        headers: appSecurityHeaders,
      },
      {
        source: "/settings/:path*",
        headers: appSecurityHeaders,
      },
    ];
  },
};

export default nextConfig;
