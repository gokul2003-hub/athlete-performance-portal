/**
 * Manual end-to-end verification with screenshots (desktop + mobile widths).
 * Also fails if ANY console error / page error occurs.
 *
 * Prereq: app running (e.g. `npm run dev` or `npm run build && npm run start`),
 *         database pushed + seeded (`npm run db:push && npm run db:seed`).
 *
 * Usage: npm run screenshots
 *        SCREENSHOT_BASE_URL=http://localhost:3100 npm run screenshots
 */
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.SCREENSHOT_BASE_URL ?? "http://localhost:3000";
const OUT = path.join(process.cwd(), "screenshots");

type Collected = { errors: string[]; shots: string[] };

function track(page: Page, bag: Collected): void {
  page.on("console", (msg) => {
    if (msg.type() === "error") bag.errors.push(`[console.error] ${msg.text()}`);
  });
  page.on("pageerror", (err) => bag.errors.push(`[pageerror] ${err.message}`));
}

async function shot(page: Page, bag: Collected, name: string): Promise<void> {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  bag.shots.push(name);
  console.log(`  📸 ${name}.png`);
}

async function randomMobile(): Promise<string> {
  return "9" + Array.from({ length: 9 }, () => Math.floor(Math.random() * 10)).join("");
}

async function register(page: Page, name: string): Promise<void> {
  await page.goto(`${BASE}/register`);
  await page.getByTestId("register-name").fill(name);
  await page.getByTestId("register-mobile").fill(await randomMobile());
  await page.getByTestId("register-district").selectOption({ index: 1 });
  await page.getByTestId("register-center").selectOption({ index: 1 });
  await page.getByTestId("register-submit").click();
  await page.getByTestId("dev-mode-banner").waitFor({ state: "visible", timeout: 15_000 });
  const otp = (await page.getByTestId("dev-otp").innerText()).trim();
  await page.getByTestId("otp-input").fill(otp);
  await page.getByTestId("verify-button").click();
  await page.waitForURL(/\/districts$/, { timeout: 15_000 });
}

async function walkHierarchy(page: Page, bag: Collected, prefix: string): Promise<void> {
  await page.locator('a[href^="/districts/"]:visible').first().click();
  await page.waitForURL(/\/districts\/[^/]+$/);
  await shot(page, bag, `${prefix}-district`);

  await page.locator('a[href^="/centers/"]:visible').first().click();
  await page.waitForURL(/\/centers\/[^/]+$/);
  await page.waitForSelector(
    '[data-testid="participant-row"]:visible, [data-testid="participant-card"]:visible'
  );
  await shot(page, bag, `${prefix}-center`);

  await page.locator('a[aria-label^="Open 4 videos folder"]:visible').first().click();
  await page.waitForURL(/\/participants\/[^/]+$/);
  await page
    .getByRole("img", { name: /assessment scores/ })
    .waitFor({ state: "visible", timeout: 20_000 })
    .catch(() => undefined);
  await page.waitForTimeout(600); // let recharts paint
  await shot(page, bag, `${prefix}-participant`);

  await page.getByTestId("play-sprint").click();
  await page.getByTestId("video-element").waitFor({ state: "visible" });
  await page.waitForTimeout(400);
  await shot(page, bag, `${prefix}-video-dialog`);
  await page.keyboard.press("Escape");
}

async function run(label: string, viewport: { width: number; height: number }, isMobile: boolean): Promise<Collected> {
  const bag: Collected = { errors: [], shots: [] };
  const browser = await chromium.launch();
  const context: BrowserContext = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: isMobile ? 2 : 1,
    locale: "en-IN",
  });
  const page = await context.newPage();
  track(page, bag);

  console.log(`\n▶ ${label} (${viewport.width}×${viewport.height})`);

  await page.goto(`${BASE}/login`);
  await shot(page, bag, `${label}-login`);

  await page.goto(`${BASE}/register`);
  await shot(page, bag, `${label}-register`);

  await register(page, `Screenshot Athlete ${label}`);
  await shot(page, bag, `${label}-districts`);

  await walkHierarchy(page, bag, label);

  await context.close();
  await browser.close();
  return bag;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });

  const health = await fetch(`${BASE}/login`).catch(() => null);
  if (!health || !health.ok) {
    console.error(`App not reachable at ${BASE}. Start it first (npm run dev).`);
    process.exit(1);
  }

  const desktop = await run("desktop", { width: 1280, height: 800 }, false);
  const mobile = await run("mobile", { width: 390, height: 844 }, true);

  const allErrors = [...desktop.errors, ...mobile.errors];
  console.log(`\nScreenshots saved: ${desktop.shots.length + mobile.shots.length} files in ${OUT}`);
  if (allErrors.length > 0) {
    console.error(`\n❌ ${allErrors.length} console/page errors:`);
    for (const e of allErrors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("✅ No console errors, no page errors.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
