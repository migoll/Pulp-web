import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: ".",
  },
  // Native/WASM image packages must load from node_modules at runtime rather
  // than being bundled — bundling breaks sharp's binary and libheif's .wasm.
  serverExternalPackages: ["sharp", "heic-decode", "libheif-js", "bmp-js"],
  // Optimize for bun runtime
  experimental: {
    optimizePackageImports: ["lucide-react", "radix-ui"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
        ],
      },
    ];
  },
};

export default nextConfig;
