import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Docker image runs the self-contained server in .next/standalone. Local builds
  // keep the regular output so `npm start` (next start) works.
  output: process.env.TRACKER_STANDALONE_BUILD ? "standalone" : undefined,
  async redirects() {
    return [
      {
        source: "/bunnings",
        destination: "/?site=bunnings",
        permanent: false,
      },
      {
        source: "/cw",
        destination: "/?site=chemist-warehouse",
        permanent: false,
      },
      {
        source: "/jb-hi-fi",
        destination: "/?site=jb-hi-fi",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
