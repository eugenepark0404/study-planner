import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel names every deployment.
  env: { BUILD: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.BUILD_NAME ?? "local" },
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: { "/api/voca": ["./private/voca.json"], "/api/mcp": ["./private/voca.json"] },
};

export default nextConfig;
