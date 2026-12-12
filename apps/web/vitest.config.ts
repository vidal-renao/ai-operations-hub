import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Components are written for Next's automatic JSX runtime (tsconfig 'preserve').
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      // Mirror the tsconfig '@/*' path so tests can load modules that use it.
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    name: 'web',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
