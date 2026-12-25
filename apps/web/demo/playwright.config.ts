import { defineConfig } from '@playwright/test';

/** The demo pages' own checks: `npx playwright test --config apps/web/demo/playwright.config.ts --trace off` */
export default defineConfig({
  testDir: '.', timeout: 30_000, fullyParallel: true, workers: 3, reporter: 'line',
  use: { baseURL: 'http://localhost:4175', viewport: { width: 390, height: 844 } },
  // npx runs from apps/web, whatever folder it is called in
  webServer: { command: 'npx vite build --config demo/vite.demo.config.ts && npx vite preview --config demo/vite.demo.config.ts --port 4175 --strictPort', url: 'http://localhost:4175', reuseExistingServer: false },
});
