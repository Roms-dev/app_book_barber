import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/api/admin-photos/*": ["./src/server/admin-photos/*.jpg"],
  },
};

export default nextConfig;
