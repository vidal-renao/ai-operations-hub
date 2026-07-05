import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@hub/core', '@hub/db', '@hub/modules', '@hub/ai', '@hub/ui', '@hub/workflow', '@hub/queue'],
  webpack(config) {
    // TypeScript workspace packages import with .js extensions (moduleResolution: bundler).
    // Webpack needs explicit extensionAlias to map .js → .ts when compiling source directly.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
    };
    return config;
  },
};

export default nextConfig;
