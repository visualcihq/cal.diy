// Screenshots of Cal.diy's main screens for VisualCI, which compares each one
// with the approved screenshot and shows what changed for review.
//
// The data comes from the seed (scripts/seed.ts), run with visualci/clock.mjs
// so its bookings land on the same dates every run. The server runs with the
// same clock, and the browser's clock is set to match.
import fs from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";

const OUT = process.env.VISUALCI_OUT ?? path.join(__dirname, "..", "visualci-out");
const NOW = Date.parse(process.env.VISUALCI_NOW ?? "2030-01-14T08:31:00Z");

const widths = { desktop: 1440, phone: 390 } as const;
const modes = ["light", "dark"] as const;
type Mode = (typeof modes)[number];

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  // Wait until nothing has changed in the DOM for 800 ms (max 10 s).
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let timer = setTimeout(done, 800);
        const observer = new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(done, 800);
        });
        const limit = setTimeout(done, 10_000);
        function done() {
          observer.disconnect();
          clearTimeout(limit);
          resolve();
        }
        observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      })
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function shoot(page: Page, name: string, width: number, mode: Mode) {
  // Move the mouse away so nothing is shown hovered.
  await page.mouse.move(0, 0);
  await settle(page);
  const file = path.join(OUT, name, `${width}-${mode}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Grow the viewport to the whole page, so that fixed bars (the phone
  // layout's navigation) sit at the bottom of the page rather than over it.
  const viewport = page.viewportSize()!;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (height > viewport.height) {
    await page.setViewportSize({ width: viewport.width, height });
    await settle(page);
  }
  await page.screenshot({ path: file, fullPage: true, animations: "disabled", caret: "hide" });
  await page.setViewportSize(viewport);
}

async function prepare(page: Page, mode: Mode, width: number) {
  await page.clock.setSystemTime(NOW);
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
  await page.context().addCookies([
    // Don't ask whether to change the profile's time zone.
    { name: "calcom-timezone-dialog", value: "1", url: process.env.NEXT_PUBLIC_WEBAPP_URL ?? "http://localhost:3000" },
  ]);
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/auth/login");
  const form = page.locator("[data-testid=login-form]");
  await form.locator("#email").fill(email);
  await form.locator("#password").fill(password);
  const response = page.waitForResponse(/\/api\/auth\/callback\/credentials/);
  await form.locator('[type="submit"]').click();
  await response;
  await page.waitForURL((url) => !url.pathname.startsWith("/auth/login"));
}

for (const [device, width] of Object.entries(widths)) {
  for (const mode of modes) {
    test.describe(`${device} ${mode}`, () => {
      test("signed out", async ({ page }) => {
        await prepare(page, mode, width);

        await page.goto("/auth/login");
        await expect(page.getByText("Welcome back")).toBeVisible();
        await shoot(page, "login", width, mode);

        // The free user has no theme of their own, so the booking pages follow
        // the system's light or dark mode.
        await page.goto("/free");
        await expect(page.getByText("Free Example").first()).toBeVisible();
        await shoot(page, "booking/profile", width, mode);

        await page.goto("/free/30min");
        await expect(page.locator('[data-testid="day"]').first()).toBeVisible();
        await shoot(page, "booking/calendar", width, mode);

        // Pick tomorrow (15 January) to show its times.
        await page.locator('[data-testid="day"]:not([data-disabled="true"])').filter({ hasText: /^15$/ }).click();
        await expect(page.locator('[data-testid="time"]').first()).toBeVisible();
        await shoot(page, "booking/times", width, mode);
      });

      test("signed in", async ({ page }) => {
        await prepare(page, mode, width);
        await login(page, "pro@example.com", "pro");

        await page.goto("/event-types");
        await expect(page.getByTestId("event-types").first()).toBeVisible();
        await shoot(page, "event-types/list", width, mode);

        // The confirmation dialog for deleting an event type.
        const options = page.locator('[data-testid^="event-type-options-"]').filter({ visible: true }).first();
        await options.click();
        await page.getByRole("menuitem", { name: /delete/i }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await shoot(page, "event-types/delete-dialog", width, mode);
        await page.keyboard.press("Escape");

        await page.goto("/bookings/upcoming");
        await expect(page.getByText("30min").first()).toBeVisible();
        await shoot(page, "bookings/upcoming", width, mode);

        await page.goto("/availability");
        await expect(page.getByTestId("schedules").first()).toBeVisible();
        await shoot(page, "availability", width, mode);

        await page.goto("/settings/my-account/profile");
        await expect(page.locator("#username, [name=username]").first()).toBeVisible();
        await shoot(page, "settings/profile", width, mode);

        // The confirmation dialog for changing the username.
        await page.getByTestId("username-input").fill("pro-example");
        const update = page.getByTestId("update-username-btn").filter({ visible: true }).first();
        await update.click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await shoot(page, "settings/change-username-dialog", width, mode);
      });
    });
  }
}
