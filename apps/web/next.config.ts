import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The API client is TypeScript source inside the monorepo, so Next compiles it.
  transpilePackages: ["@mirror/api-client"],
  poweredByHeader: false,
};

export default nextConfig;
