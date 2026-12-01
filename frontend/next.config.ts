import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.DENTAL_DEV_PORT ? { distDir: `.next/dev-${process.env.DENTAL_DEV_PORT}` } : {}),
  output: process.env.DENTAL_STANDALONE_BUILD === "1" ? "standalone" : undefined,
};

export default nextConfig;
