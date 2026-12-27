import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel names every deployment.
  env: { BUILD: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.BUILD_NAME ?? "local" },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
