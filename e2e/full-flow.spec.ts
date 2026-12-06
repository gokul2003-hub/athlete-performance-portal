import { expect, test, type Page } from "@playwright/test";

/** Random Indian mobile for this run (unique per test → no rate-limit clashes). */
function randomMobile(): string {
  return "9" + Array.from({ length: 9 }, () => Math.floor(Math.random() * 10)).join("");
}

/** Read the OTP shown in the clearly-marked DEV MODE banner (dev provider). */
async function readDevOtp(page: Page): Promise<string> {
  const banner = page.getByTestId("dev-mode-banner");
  await expect(banner).toBeVisible({ timeout: 15_000 });
  await expect(banner).toContainText("DEV MODE");
  const text = (await page.getByTestId("dev-otp").innerText()).trim();
  expect(text).toMatch(/^\d{6}$/);
  return text;
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

async function registerFreshUser(page: Page, name: string): Promise<string> {
  const mobile = randomMobile();
  await page.goto("/register");
  await page.getByTestId("register-name").fill(name);
  await page.getByTestId("register-mobile").fill(mobile);
  await page.getByTestId("register-district").selectOption({ index: 1 });
  await page.getByTestId("register-center").selectOption({ index: 1 });
  await page.getByTestId("register-submit").click();
  const otp = await readDevOtp(page);
  await page.getByTestId("otp-input").fill(otp);
  await page.getByTestId("verify-button").click();
  await expect(page).toHaveURL(/\/districts$/);
  return mobile;
}

async function loginWithOtp(page: Page, mobile: string): Promise<void> {
  await page.goto("/login");
  await page.getByTestId("login-mobile").fill(mobile);
  await page.getByTestId("send-otp-button").click();
  const otp = await readDevOtp(page);
  await page.getByTestId("otp-input").fill(otp);
  await page.getByTestId("verify-button").click();
  await expect(page).toHaveURL(/\/districts$/);
}

test.describe("full journey", () => {
  test("register → WhatsApp OTP (dev) → login → district → center → results & ranking", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    const mobile = randomMobile();

    // --- Register ---
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: /Register as an athlete/ })).toBeVisible();
    await page.getByTestId("register-name").fill("Sample Test Athlete");
    await page.getByTestId("register-mobile").fill(mobile);

    // District → center cascade
    await page.getByTestId("register-district").selectOption({ index: 1 });
    const centerSelect = page.getByTestId("register-center");
    await expect(centerSelect).toBeEnabled();
    await expect(centerSelect.locator("option")).not.toHaveCount(1); // more than placeholder
    await centerSelect.selectOption({ index: 1 });

    await page.getByTestId("register-submit").click();

    // --- OTP step (dev mode banner carries the code) ---
    const otp = await readDevOtp(page);
    await page.getByTestId("otp-input").fill(otp);
    await page.getByTestId("verify-button").click();
    await expect(page).toHaveURL(/\/districts$/);
    await expect(page.getByRole("heading", { name: "Districts", exact: true })).toBeVisible();

    // --- Logout then login (WhatsApp OTP) ---
    await page.getByTestId("logout-button").click();
    await expect(page).toHaveURL(/\/login/);
    await loginWithOtp(page, mobile);

    // Header shows the signed-in athlete
    await expect(page.getByText("Sample Test Athlete")).toBeVisible();
    await expect(page.getByText("Athlete", { exact: true })).toBeVisible();

    // --- Districts → District → Center ---
    await page.locator('a[href^="/districts/"]:visible').first().click();
    await expect(page).toHaveURL(/\/districts\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.locator('a[href^="/centers/"]:visible').first().click();
    await expect(page).toHaveURL(/\/centers\/[^/]+$/);
    await expect(
      page.locator('[data-testid="participant-row"]:visible, [data-testid="participant-card"]:visible').first()
    ).toBeVisible();

    // Search filters the list
    const search = page.getByTestId("center-search");
    await search.fill("ZZZ-NOT-A-NAME");
    await search.press("Enter");
    await expect(page.getByText(/No athletes match your search/)).toBeVisible();
    // Clear via the dedicated control
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(
      page.locator('[data-testid="participant-row"]:visible, [data-testid="participant-card"]:visible').first()
    ).toBeVisible();

    // --- Open the 4 Videos Folder ---
    const folder = page
      .locator('a[aria-label^="Open 4 videos folder"]:visible')
      .first();
    await folder.click();
    await expect(page).toHaveURL(/\/participants\/[^/]+$/);

    // --- Result & ranking view ---
    await expect(page.getByTestId("participant-name")).toBeVisible();
    await expect(page.getByTestId("participant-id")).toBeVisible();
    await expect(page.getByTestId("participant-mobile")).toBeVisible();

    for (const type of ["sprint", "jump", "plank", "agility"]) {
      await expect(page.getByTestId(`video-card-${type}`)).toBeVisible();
      await expect(page.getByTestId(`metric-${type}`)).toBeVisible();
      await expect(page.getByTestId(`score-${type}`)).toBeVisible();
    }

    // Rank cards + overall badge (seeded data guarantees ranked athletes exist)
    await expect(page.getByTestId("overall-rank-badge")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Center leaderboard — top 10" })).toBeVisible();

    // Leaderboard highlights the current athlete when ranked
    const unrankedBanner = page.getByTestId("unranked-banner");
    if (!(await unrankedBanner.isVisible().catch(() => false))) {
      await expect(page.getByTestId("leaderboard-current").first()).toBeVisible();
    }

    // --- Score chart renders (client-only recharts) ---
    await expect(page.getByRole("img", { name: /assessment scores/ })).toBeVisible({
      timeout: 15_000,
    });

    // --- Modal video player ---
    await page.getByTestId("play-sprint").click();
    await expect(page.getByTestId("video-element")).toBeVisible();
    await expect(page.getByTestId("video-element")).toHaveAttribute("src", /sample\.mp4$/);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("video-element")).toBeHidden();

    // --- Breadcrumb navigation back up the hierarchy ---
    const breadcrumb = page.getByLabel("Breadcrumb");
    await expect(breadcrumb).toContainText("Districts");
    await breadcrumb.getByRole("link", { name: "Districts", exact: true }).click();
    await expect(page).toHaveURL(/\/districts$/);

    // No console errors during the whole journey
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

test.describe("security & roles", () => {
  test("protected routes redirect anonymous users to /login", async ({ page }) => {
    await page.goto("/districts");
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.goto("/participants/anything");
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test("wrong OTP shows a generic error and the code stays usable", async ({ page }) => {
    const mobile = randomMobile();
    await page.goto("/register");
    await page.getByTestId("register-name").fill("OTP Guard Tester");
    await page.getByTestId("register-mobile").fill(mobile);
    await page.getByTestId("register-district").selectOption({ index: 1 });
    await page.getByTestId("register-center").selectOption({ index: 1 });
    await page.getByTestId("register-submit").click();
    const otp = await readDevOtp(page);

    const wrong = otp === "000000" ? "111111" : "000000";
    await page.getByTestId("otp-input").fill(wrong);
    await page.getByTestId("verify-button").click();
    await expect(page.getByTestId("otp-error")).toHaveText(/Invalid or expired code/);
    await expect(page).toHaveURL(/\/register/);

    // The correct code still works afterwards (attempts not yet exhausted)
    await page.getByTestId("otp-input").fill(otp);
    await page.getByTestId("verify-button").click();
    await expect(page).toHaveURL(/\/districts$/);
  });

  test("participant sees masked mobiles for others; admin sees full numbers", async ({ page }) => {
    // E.164 as configured (Playwright doesn't load .env — fallback matches it).
    const adminMobile = process.env.ADMIN_MOBILE ?? "+919876543210";

    // 1) Register a normal athlete and open another (seeded) athlete's profile
    await registerFreshUser(page, "Mask Check Athlete");
    await page.locator('a[href^="/districts/"]:visible').first().click();
    await page.locator('a[href^="/centers/"]:visible').first().click();

    const otherFolder = page
      .locator(
        'a[aria-label^="Open 4 videos folder"]:visible:not([aria-label*="Mask Check Athlete"])'
      )
      .first();
    await expect(otherFolder).toBeVisible();
    await otherFolder.click();
    await expect(page).toHaveURL(/\/participants\/[^/]+$/);

    // Not self → masked like +91 98****1234
    const mobileText = await page.getByTestId("participant-mobile").innerText();
    expect(mobileText.trim()).toMatch(/^\+91 \d{2}\*{4}\d{4}$/);
    await expect(page.getByText("(full number hidden)")).toBeVisible();

    // 2) Log in as the seeded admin (ADMIN_MOBILE) and reopen the same profile
    await page.getByTestId("logout-button").click();
    await expect(page).toHaveURL(/\/login/);
    await loginWithOtp(page, adminMobile);

    await expect(page.getByText("Admin", { exact: true })).toBeVisible();
    await page.locator('a[href^="/districts/"]:visible').first().click();
    await page.locator('a[href^="/centers/"]:visible').first().click();
    await page
      .locator('a[aria-label^="Open 4 videos folder"]:visible')
      .first()
      .click();
    await expect(page).toHaveURL(/\/participants\/[^/]+$/);

    const adminView = await page.getByTestId("participant-mobile").innerText();
    expect(adminView.trim()).toMatch(/^\+91 \d{10}$/);
    await expect(page.getByText("(full number hidden)")).toHaveCount(0);
  });
});
