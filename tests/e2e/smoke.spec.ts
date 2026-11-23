import { expect, test } from "@playwright/test";

test.describe("Phase 0 — App Shell smoke", () => {
  test("redirects / to /today, navigates shell routes, and switches themes", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();

    // Default theme is midnight
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");

    // Navigate to Progress
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Progress" }).click();
    await expect(page).toHaveURL(/\/progress$/);
    await expect(page.getByRole("heading", { name: "Progress", level: 1 })).toBeVisible();

    // Navigate to /design living style guide
    await page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name: "Design System" })
      .click();
    await expect(page).toHaveURL(/\/design$/);
    await expect(page.getByRole("heading", { name: "SpeakCamp Design System", level: 1 })).toBeVisible();

    // Toggle theme to daybreak via button on /design
    await page.getByRole("button", { name: "Daybreak", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "daybreak");

    // Toggle back to midnight via sidebar toggle
    await page.getByRole("button", { name: /Switch theme to midnight/i }).first().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
  });

  test("renders mobile bottom navigation at 375px width", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/today");

    const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole("link", { name: "Camps" }).click();
    await expect(page).toHaveURL(/\/camps$/);
    await expect(page.getByRole("heading", { name: "Camps", level: 1 })).toBeVisible();
  });
});
