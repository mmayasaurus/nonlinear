import { defineConfig, devices } from '@playwright/test'

// The built pages. With port 0 the system picks a free one, so that several agents can
// test at once. Playwright reads it from what Vite prints, into WINDOW_PORT and
// GALLERY_PORT.
const preview = 'vite preview --host 127.0.0.1 --port 0'

const isCI = process.env['CI'] !== undefined

export default defineConfig({
  testDir: 'tests',
  // A test left on its own with `.only` would hide the others.
  forbidOnly: isCI,
  // Each test stands on its own. GitHub runs one half of them on each of two Macs, and without
  // this only whole files could go to one or the other.
  fullyParallel: true,
  // One after the other on GitHub. Its Linux computers take three where no test looks at the
  // clock: `scripts/browser-part.sh`.
  ...(isCI && { workers: 1 }),
  // The Macs of GitHub are slower. Less than the job there may take, so that it ends with a list.
  globalTimeout: (isCI ? 30 : 10) * 60_000,
  // Twice and three times what is usual. On a busy computer the first page alone can take
  // half a minute, and nothing gets slower by it if all is well. Tests that lay out
  // very many texts take up to 55 seconds on a Mac of GitHub.
  timeout: (isCI ? 120 : 60) * 1_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
  // The window is a WebKit view, so only WebKit counts.
  projects: [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }],
  webServer: [
    { command: preview, wait: { stdout: /http:\/\/127\.0\.0\.1:(?<window_port>\d+)\// } },
    {
      command: `${preview} --mode gallery`,
      wait: { stdout: /http:\/\/127\.0\.0\.1:(?<gallery_port>\d+)\// },
    },
  ],
})
