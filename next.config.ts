import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    resolveAlias: {
      // Cursor identity helpers import .js paths that resolve to sibling .ts sources.
      "./identity.dev.js": "./cursor/identity.dev.ts",
      "./identity.js": "./cursor/identity.ts",
    },
  },
};

export default nextConfig;
