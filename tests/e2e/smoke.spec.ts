import { expect, test } from "@playwright/test";

test.describe("SpeakCamp — Production Smoke, Security & Accessibility", () => {
  test("redirects unauthenticated visitors from all protected app routes to /login", async ({
    page,
  }) => {
    const protectedRoutes = [
      "/today",
      "/progress",
      "/camps",
      "/camps/new",
      "/shadowing",
      "/repeat-talk",
      "/learn",
      "/learn/patterns",
      "/fix-mistakes",
      "/history",
      "/shop",
      "/notifications",
      "/profile",
    ];

    for (const route of protectedRoutes) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();
    }
  });

  test("navigates across login, signup, forgot-password, and deleted-account notice", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
    await expect(page.getByRole("button", { name: /Continue with Google/i })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();

    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/signup$/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Join SpeakCamp", level: 1 })).toBeVisible();

    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });

    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/, { timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: "Reset your password", level: 1 }),
    ).toBeVisible();

    await page.goto("/login?deleted=1");
    await expect(page.getByRole("status")).toContainText("permanently deleted");
  });

  test("serves PWA manifest, service worker, robots.txt, and healthcheck", async ({ request }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name?: string;
      short_name?: string;
      display?: string;
    };
    expect(manifest.short_name).toBe("SpeakCamp");
    expect(manifest.name).toContain("SpeakCamp");
    expect(manifest.display).toBe("standalone");

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    expect(await swRes.text()).toContain("push");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);

    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const health = (await healthRes.json()) as { ok?: boolean };
    expect(health.ok).toBe(true);
  });

  test("blocks unauthenticated access to account export, deletion, and cron endpoints", async ({
    request,
  }) => {
    const exportRes = await request.get("/api/account/export");
    expect([401, 503]).toContain(exportRes.status());

    const deleteRes = await request.post("/api/account/delete", {
      data: { confirmation: "DELETE" },
    });
    expect([401, 503]).toContain(deleteRes.status());

    const reminderCron = await request.get("/api/cron/reminders");
    expect([401, 503]).toContain(reminderCron.status());

    const rolloverCron = await request.get("/api/cron/daily-rollover");
    expect([401, 503]).toContain(rolloverCron.status());
  });

  test("renders dev /design shell, exposes skip-to-content link, and switches themes", async ({
    page,
  }) => {
    await page.goto("/design");
    await expect(page.getByRole("heading", { name: "SpeakCamp Design System", level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");

    // Verify skip link and main landmark exist for keyboard accessibility
    const skipLink = page.getByRole("link", { name: "Skip to main content" });
    await expect(skipLink).toHaveAttribute("href", "#main-content");
    await expect(page.locator("main#main-content")).toBeVisible();

    await page.getByRole("button", { name: "Daybreak", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "daybreak");

    await page.getByRole("button", { name: /Switch theme to midnight/i }).first().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
  });

  test("renders cleanly on mobile viewport (375px) without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();

    const loginOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(loginOverflow).toBe(false);

    await page.goto("/design");
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  });
});
