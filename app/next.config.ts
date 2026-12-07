import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // The homepage copy lives in content/site.json and is read at request time.
  outputFileTracingIncludes: {
    "/*": ["./content/**/*.json"],
  },
  turbopack: {
    resolveAlias: {
      fs: false,
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
