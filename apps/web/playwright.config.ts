import { defineConfig, devices } from '@playwright/test';
import type { PlaywrightTestConfig } from '@playwright/test';

const isCI = Boolean(process.env['CI']);
const baseURL = process.env['E2E_BASE_URL'] ?? 'http://localhost:3000';

// Local runs reuse the pre-installed Chromium only when PW_LOCAL_CHROMIUM is set.
// In CI the browser comes from `npx playwright install --with-deps chromium`.
const useLocalChromium = Boolean(process.env['PW_LOCAL_CHROMIUM']);

const config: PlaywrightTestConfig = {
  testDir: './e2e',
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['github']] : 'list',
  use: {
    baseURL,
    trace: process.env['E2E_TRACE'] === 'on' ? 'on' : 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(useLocalChromium ? { launchOptions: { executablePath: '/opt/pw-browsers/chromium' } } : {}),
      },
    },
  ],
};

if (isCI) config.workers = 1;

// Off by default so a local run never starts the app (and thus never touches the DB) implicitly.
if (process.env['E2E_START_SERVER'] === '1') {
  config.webServer = {
    command: 'pnpm start',
    url: `${baseURL}/gate`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  };
}

export default defineConfig(config);
