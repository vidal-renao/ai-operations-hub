import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@hub/core', '@hub/db', '@hub/modules', '@hub/ai', '@hub/ui'],
};

export default nextConfig;
