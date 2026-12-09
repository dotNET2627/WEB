import type { NextConfig } from "next";

const devPort = process.env.DENTAL_DEV_PORT;
const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(devPort ? {
    distDir: `.next-dev/dev-${devPort}`,
    typescript: { tsconfigPath: `.next-dev/tsconfig.dev-${devPort}.json` },
  } : {}),
  output: "standalone",
};

export default nextConfig;