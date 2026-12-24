import { defineConfig } from '@playwright/test'

const BUILT = 'node_modules/.browser-test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  use: {
    actionTimeout: 5_000,
    baseURL: 'http://localhost:5199',
    viewport: { width: 1440, height: 900 },
  },
  // A built copy in its own folder, so this never gets in the way of `npm run dev`.
  webServer: { command: `npx vite build --outDir ${BUILT} && npx vite preview --outDir ${BUILT} --port 5199 --strictPort`, url: 'http://localhost:5199', reuseExistingServer: false },
})
