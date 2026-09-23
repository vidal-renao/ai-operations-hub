import type { NextConfig } from 'next';
import { securityHeaders } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ['@hub/core', '@hub/db', '@hub/modules', '@hub/ai', '@hub/ui', '@hub/workflow'],
  // Baseline security headers on every response, incl. error/not-found pages (FR-HARD-01).
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders() }];
  },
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
