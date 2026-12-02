import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  forbidOnly: true,
  use: { browserName: 'chromium', trace: 'retain-on-failure' }
})
