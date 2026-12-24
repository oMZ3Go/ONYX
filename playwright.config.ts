import { defineConfig } from "@playwright/test";
const development = process.env.ONYX_E2E_DEV === "1";
// Keep production verification independent of a developer's running Studio.
const port = development ? 3002 : 3103;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 7000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    // Existing editor journeys start at a chosen desktop layout. First-visit tests use fresh storage.
    storageState: {
      // Existing registration fixtures target the back. First-run cases start with empty storage.
      cookies: [
        {
          name: "onyx-studio-view-v1",
          value: "back",
          domain: "127.0.0.1",
          path: "/",
          expires: -1,
          httpOnly: false,
          secure: false,
          sameSite: "Lax",
        },
      ],
      origins: [
        {
          origin: baseURL,
          localStorage: [
            {
              name: "onyx-studio-desktop-v3",
              value: JSON.stringify({
                version: 3,
                preset: "split",
                side: "left",
                first: "library",
                widths: { library: 320, layers: 320 },
                stackWidth: 320,
                collapsed: { library: false, layers: false },
                split: 0.5,
              }),
            },
          ],
        },
      ],
    },
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run ${development ? "dev" : "start"} -- --port ${port}`,
    url: `${baseURL}/ar`,
    reuseExistingServer: development && !process.env.CI,
    timeout: 120000,
  },
});
