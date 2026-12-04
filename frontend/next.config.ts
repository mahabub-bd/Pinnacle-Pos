import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  ...(process.env.NEXT_STANDALONE === '1'
    ? { output: 'standalone' as const }
    : {}),
};

export default nextConfig;
