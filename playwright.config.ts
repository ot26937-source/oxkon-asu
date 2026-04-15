import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './packages/web/tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 20_000
  },
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure'
  },
  webServer: [
    {
      command: 'npm run api:dev',
      url: 'http://localhost:4000/api/v1/docs',
      reuseExistingServer: true,
      timeout: 120_000
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:3000',
      reuseExistingServer: true,
      timeout: 120_000
    }
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
})
