import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

// Committee decision links carry a signed token, and deal pages are private. Neither may
// leak through a referrer or end up in a search index. Later rules override earlier ones.
const PRIVATE_HEADERS = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  basePath: "/tickets",
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/decide/:token*", headers: PRIVATE_HEADERS },
      { source: "/deal/:id*", headers: PRIVATE_HEADERS },
      { source: "/committee", headers: PRIVATE_HEADERS },
      { source: "/admin", headers: PRIVATE_HEADERS },
    ];
  },
  async redirects() {
    return [{ source: "/", destination: "/tickets", basePath: false, permanent: false }];
  },
};

export default nextConfig;
