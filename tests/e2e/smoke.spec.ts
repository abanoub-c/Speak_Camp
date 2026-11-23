import { expect, test } from "@playwright/test";

test.describe("Phase 1 — Auth guard, Auth pages & Design Shell", () => {
  test("redirects unauthenticated visitors from protected routes to /login", async ({ page }) => {
    await page.goto("/today");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();

    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile$/);

    await page.goto("/camps");
    await expect(page).toHaveURL(/\/login\?next=%2Fcamps$/);

    await page.goto("/camps/new");
    await expect(page).toHaveURL(/\/login\?next=%2Fcamps%2Fnew$/);
  });

  test("navigates across login, signup, and forgot-password pages", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
    await expect(page.getByRole("button", { name: /Continue with Google/i })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();

    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { name: "Join SpeakCamp", level: 1 })).toBeVisible();

    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(
      page.getByRole("heading", { name: "Reset your password", level: 1 }),
    ).toBeVisible();
  });

  test("renders dev /design shell and switches themes", async ({ page }) => {
    await page.goto("/design");
    await expect(page.getByRole("heading", { name: "SpeakCamp Design System", level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");

    await page.getByRole("button", { name: "Daybreak", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "daybreak");

    await page.getByRole("button", { name: /Switch theme to midnight/i }).first().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
  });

  test("renders cleanly on mobile viewport (375px)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();

    await page.goto("/design");
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  });
});
