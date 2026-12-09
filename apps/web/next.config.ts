import type { NextConfig } from 'next';
import { readFileSync } from 'node:fs';
import { securityHeaders } from './src/lib/security-headers';

// Single source of truth for the displayed app version: the workspace root package.json.
const appVersion = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }).version;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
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
