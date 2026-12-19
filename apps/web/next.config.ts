import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The API client is TypeScript source inside the monorepo, so Next compiles it.
  transpilePackages: ["@mirror/api-client"],
  poweredByHeader: false,
  // Lets you open the dev server from your network address (e.g. http://172.24.0.1:3000) without hot-reload being blocked.
  allowedDevOrigins: ["172.24.0.1", "127.0.0.1"],
};

export default nextConfig;
