import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    // Application form posts include the resume (max 10 MB, see apply-config.ts).
    serverActions: { bodySizeLimit: "11mb" },
  },
};

export default nextConfig;
