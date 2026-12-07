import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
// Set PW_CHANNEL=chrome to use an installed Google Chrome instead of Playwright's download.
const channel = process.env.PW_CHANNEL;
// Set PW_ALL_BROWSERS=1 to add Firefox and WebKit. WebKit is Safari's engine, not Safari itself.
const otherBrowsers = process.env.PW_ALL_BROWSERS
  ? [
      { name: 'firefox', use: { ...devices['Desktop Firefox'], channel: undefined } },
      { name: 'webkit', use: { ...devices['Desktop Safari'], channel: undefined } },
      { name: 'webkit-phone', use: { ...devices['iPhone 14'], channel: undefined } },
    ]
  : [];

/**
 * `npm run test:e2e` checks public pages and the unconfigured state.
 * `npm run test:e2e:emulator` adds sign-in and messaging against the Firebase emulators.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', channel },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    ...otherBrowsers,
  ],
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
  },
});
