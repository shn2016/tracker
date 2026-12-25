import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
