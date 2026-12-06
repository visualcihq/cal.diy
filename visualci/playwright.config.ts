// Playwright config for the VisualCI screenshots (visualci/screenshots.spec.ts).
// The app is already running (see .github/workflows/visualci.yml), so there's
// no webServer here.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /screenshots\.spec\.ts/,
  timeout: 5 * 60 * 1000,
  workers: 2,
  fullyParallel: true,
  reporter: [["list"]],
  outputDir: "../test-results/visualci",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.NEXT_PUBLIC_WEBAPP_URL ?? "http://localhost:3000",
    locale: "en-US",
    timezoneId: "Europe/London",
    navigationTimeout: 60_000,
    actionTimeout: 20_000,
  },
});
