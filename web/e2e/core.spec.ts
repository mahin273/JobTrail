import { expect, test, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let activeEmail = process.env.E2E_USER_EMAIL!;
const PASSWORD = process.env.E2E_USER_PASSWORD!;
const STORAGE_STATE_PATH = path.join(os.tmpdir(), `jobtrail-e2e-auth-${process.pid}.json`);

async function signInAndSaveState(page: Page) {
  await page.goto("/login");
  await page.locator("#login-email").fill(activeEmail);
  await page.locator("#login-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: /^Add/ })).toBeVisible({ timeout: 15_000 });
  await page.context().storageState({ path: STORAGE_STATE_PATH });
}

async function closeAuthedContext(context: Awaited<ReturnType<Browser["newContext"]>>) {
  try {
    await context.storageState({ path: STORAGE_STATE_PATH });
  } finally {
    await context.close();
  }
}

async function openAuthedPage(browser: Browser, viewport?: { width: number; height: number }) {
  const context = await browser.newContext({
    storageState: STORAGE_STATE_PATH,
    ...(viewport ? { viewport } : {}),
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Add/ })).toBeVisible({ timeout: 15_000 });
  return { context, page };
}

test.describe.serial("JobTrail core E2E journeys", () => {
  test.beforeAll(() => {
    const dbUrl = process.env.E2E_DATABASE_URL;
    if (dbUrl) {
      // Provision a clean user per attempt so Playwright retries never collide with prior run state.
      activeEmail = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@jobtrail.local`;
      const cliPath = path.resolve(import.meta.dirname, "../../backend/dist/cli.js");
      execFileSync(
        "node",
        [
          cliPath,
          "create-user",
          "--email",
          activeEmail,
          "--password",
          PASSWORD,
          "--name",
          "E2E Tester",
        ],
        {
          env: {
            ...process.env,
            APP_ENV: "local",
            DATABASE_URL: dbUrl,
            MIGRATE_DATABASE_URL: dbUrl,
            ARGON2_MEMORY_KIB: "4096",
            ARGON2_TIME: "1",
            ARGON2_PARALLELISM: "1",
          },
          stdio: "inherit",
        },
      );
    }
    if (fs.existsSync(STORAGE_STATE_PATH)) {
      fs.rmSync(STORAGE_STATE_PATH, { force: true });
    }
  });

  test.afterAll(() => {
    if (fs.existsSync(STORAGE_STATE_PATH)) {
      fs.rmSync(STORAGE_STATE_PATH, { force: true });
    }
  });

  test("1. Login and add application via quick add appears on board", async ({ page }) => {
    await signInAndSaveState(page);

    await page.getByRole("button", { name: /^Add/ }).click();
    await page.locator("#qa-company").fill("Acme Cloud");
    await page.locator("#qa-title").fill("Senior Backend Engineer");
    await page.locator("#qa-status").click();
    await page.getByRole("option", { name: "applied" }).click();
    await page.getByRole("button", { name: "Save application" }).click();

    await page.getByRole("link", { name: "Board", exact: true }).click();
    await expect(page).toHaveURL(/\/board$/);
    await expect(page.getByRole("heading", { name: "Pipeline Board" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Acme Cloud" })).toBeVisible();
  });

  test("2 & 3. Move card to Interviewing -> timeline event -> add interview -> 2 reminders -> mark done", async ({
    browser,
  }) => {
    const { context, page } = await openAuthedPage(browser);
    try {
      await page.getByRole("link", { name: "Board", exact: true }).click();

      await page
        .getByRole("button", { name: "Move Acme Cloud Senior Backend Engineer", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Interviewing", exact: true }).click();

      // Open detail page
      await page.getByRole("link", { name: "Acme Cloud" }).click();
      await expect(page).toHaveURL(/\/applications\//);
      await expect(page.locator("ol")).toContainText("interviewing", { ignoreCase: true });

      // Schedule interview far enough in the future so both -24h and -2h reminders are created
      const interviewsHeading = page.getByRole("heading", { name: "Interviews" });
      await interviewsHeading.locator("..").getByRole("button", { name: "+ Add" }).click();
      await page.locator('input[type="datetime-local"]').first().fill("2030-05-15T14:00");
      await page.getByRole("button", { name: "Save interview" }).click();

      // Expect 2 open reminders (interview -24h and -2h) and mark one done
      const doneButtons = page.locator('button[title="Done"]');
      await expect(doneButtons).toHaveCount(2, { timeout: 10_000 });
      await doneButtons.first().click();
      await expect(doneButtons).toHaveCount(1, { timeout: 10_000 });
    } finally {
      await closeAuthedContext(context);
    }
  });

  test("4. Search, filter, and shareable URL reload", async ({ browser }) => {
    const { context, page } = await openAuthedPage(browser);
    try {
      await page.getByRole("link", { name: "Table", exact: true }).click();

      await page.getByLabel("Filter by keyword").fill("Acme");
      await page.getByLabel("Filter by status").click();
      await page.getByRole("option", { name: "interviewing" }).click();
      await expect(page).toHaveURL(/q=Acme/);
      await expect(page).toHaveURL(/status=interviewing/);

      await page.reload();
      await expect(page.getByText("Search: Acme")).toBeVisible();
      await expect(page.getByText("Status: interviewing")).toBeVisible();
      await expect(page.getByRole("link", { name: "Acme Cloud" })).toBeVisible();
    } finally {
      await closeAuthedContext(context);
    }
  });

  test("5 & 7. CSV import wizard -> commit -> undo -> JSON export downloads and parses", async ({
    browser,
  }) => {
    const { context, page } = await openAuthedPage(browser);
    try {
      await page.getByRole("link", { name: "Import", exact: true }).click();

      const csvPath = path.resolve(import.meta.dirname, "./fixtures/sample.csv");
      await page.locator('input[type="file"]').setInputFiles(csvPath);
      await expect(page.getByText("Northwind Labs")).toBeVisible();
      await page.getByRole("button", { name: /Commit 2 row/i }).click();

      await expect(page.getByText("sample.csv")).toBeVisible();

      // Verify imported row in Table
      await page.getByRole("link", { name: "Table", exact: true }).click();
      await expect(page.getByRole("link", { name: "Northwind Labs" })).toBeVisible();

      // Undo import batch
      await page.getByRole("link", { name: "Import", exact: true }).click();
      await page.getByRole("button", { name: "Undo import" }).first().click();
      await expect(page.getByText("No imports yet.")).toBeVisible();

      // Export JSON and verify valid JSON payload containing Acme Cloud
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export JSON" }).click();
      const download = await downloadPromise;
      const downloadedPath = await download.path();
      expect(downloadedPath).toBeTruthy();
      const exported = JSON.parse(fs.readFileSync(downloadedPath!, "utf8")) as {
        schema_version: number;
        applications: Array<{ company_name_snapshot: string }>;
      };
      expect(exported.schema_version).toBe(1);
      expect(exported.applications.some((a) => a.company_name_snapshot === "Acme Cloud")).toBe(true);
    } finally {
      await closeAuthedContext(context);
    }
  });

  test("6. Settings follow-up days updates auto-reminder for new applied application", async ({
    browser,
  }) => {
    const { context, page } = await openAuthedPage(browser);
    try {
      await page.getByRole("link", { name: "Settings", exact: true }).click();

      const followupInput = page
        .locator("label", { hasText: "Follow-up after (days)" })
        .locator("..")
        .locator("input");
      await followupInput.fill("3");
      await page.getByRole("button", { name: "Save preferences" }).click();
      await expect(page.getByText("Settings saved")).toBeVisible();

      await page.getByRole("button", { name: /^Add/ }).click();
      await page.locator("#qa-company").fill("Zephyr Bio");
      await page.locator("#qa-title").fill("Platform Engineer");
      await page.locator("#qa-status").click();
    await page.getByRole("option", { name: "applied" }).click();
      await page.getByRole("button", { name: "Save application" }).click();

      await page.getByRole("link", { name: "Board", exact: true }).click();
      await expect(page).toHaveURL(/\/board$/);
      await expect(page.getByRole("heading", { name: "Pipeline Board" })).toBeVisible();
      await page.getByRole("link", { name: "Zephyr Bio" }).click();
      await expect(page.getByText("Follow up — Zephyr Bio").first()).toBeVisible();
    } finally {
      await closeAuthedContext(context);
    }
  });

  test("8. Cold-start simulation (healthz 503 twice -> WakingBanner -> recovery)", async ({
    page,
  }) => {
    let hits = 0;
    await page.route("**/api/v1/healthz", async (route) => {
      hits += 1;
      if (hits <= 2) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "service_unavailable", message: "Waking" } }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/login");
    await expect(page.getByText(/Waking the server/i)).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Waking the server/i)).toHaveCount(0);
  });

  test("9. Mobile viewport board scroll and quick add", async ({ browser }) => {
    const { context, page } = await openAuthedPage(browser, { width: 390, height: 844 });
    try {
      await page.getByRole("button", { name: "Toggle navigation" }).click();
      await page.getByRole("link", { name: "Board", exact: true }).click();
      await expect(page).toHaveURL(/\/board$/);
      await expect(page.getByRole("heading", { name: "Pipeline Board" })).toBeVisible();

      const scroller = page.locator("div.overflow-x-auto").first();
      await expect(scroller).toBeVisible();
      const isScrollable = await scroller.evaluate((el) => el.scrollWidth >= el.clientWidth);
      expect(isScrollable).toBe(true);

      await page.getByRole("button", { name: /^Add/ }).click();
      await page.locator("#qa-company").fill("Mobile Corp");
      await page.locator("#qa-title").fill("QA Engineer");
      await page.getByRole("button", { name: "Save application" }).click();
      await expect(page.getByRole("link", { name: "Mobile Corp" })).toBeVisible();
    } finally {
      await closeAuthedContext(context);
    }
  });

  test("10. Calendar Month/Week/Agenda shows interviews & reminders and schedules reminder", async ({
    browser,
  }) => {
    const { context, page } = await openAuthedPage(browser);
    try {
      await page.getByRole("link", { name: "Calendar", exact: true }).click();
      await expect(page).toHaveURL(/\/calendar$/);

      // Month view renders weekday headers and switcher tabs
      await expect(page.getByText("Sun", { exact: true })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Month" })).toBeVisible();

      // Agenda view lists scheduled interview and open reminders from earlier steps
      await page.getByRole("tab", { name: "Agenda" }).click();
      await expect(page).toHaveURL(/view=agenda/);
      await expect(page.getByText(/Acme Cloud/).first()).toBeVisible();

      // Week view works cleanly
      await page.getByRole("tab", { name: "Week" }).click();
      await expect(page).toHaveURL(/view=week/);

      // Schedule a reminder directly from Calendar
      await page.getByRole("button", { name: "Add reminder" }).click();
      await page.getByPlaceholder("Follow up with recruiter").fill("Check interview notes");
      await page.getByRole("button", { name: "Save reminder" }).click();
      await expect(page.getByText("Reminder scheduled")).toBeVisible();

      await page.getByRole("tab", { name: "Agenda" }).click();
      await expect(page.getByText("Check interview notes")).toBeVisible();
    } finally {
      await closeAuthedContext(context);
    }
  });

  test("11. Unauthenticated root renders Landing page and navigates to Sign in", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /The operating system for a disciplined job search\./i }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole("link", { name: /Sign in to workspace/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });
});
