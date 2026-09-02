import { test, expect } from "@playwright/test";

test.describe("Authentication Flow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("should navigate to register page", async ({ page }) => {
    await page.click('a[href="/register"]');
    await expect(page).toHaveURL("/register");
    await expect(page.locator("h1")).toContainText("Create your account");
  });

  test("should navigate to login page", async ({ page }) => {
    await page.click('a[href="/login"]');
    await expect(page).toHaveURL("/login");
    await expect(page.locator("h1")).toContainText("Sign in to your account");
  });

  test("should show password strength indicator on register", async ({ page }) => {
    await page.goto("/register");
    await page.fill('input[placeholder="Password"]', "weak");
    await expect(page.locator("text=Very weak")).toBeVisible();
    
    await page.fill('input[placeholder="Password"]', "StrongPass123!");
    await expect(page.locator("text=Excellent")).toBeVisible();
  });
});

test.describe("Home Page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("should load without errors", async ({ page }) => {
    await expect(page.locator("h1")).toContainText("Chat that respects you");
  });

  test("should be scrollable", async ({ page }) => {
    const body = page.locator("body");
    const scrollHeight = await body.evaluate((el) => el.scrollHeight);
    const clientHeight = await body.evaluate((el) => el.clientHeight);
    expect(scrollHeight).toBeGreaterThan(clientHeight);
  });

  test("should have download section", async ({ page }) => {
    await expect(page.locator("text=Download Flopram")).toBeVisible();
  });

  test("should have features section", async ({ page }) => {
    await expect(page.locator("text=Everything you need to chat")).toBeVisible();
  });

  test("should have audience cards", async ({ page }) => {
    await expect(page.locator("text=Everyday Users")).toBeVisible();
    await expect(page.locator("text=Teams & Businesses")).toBeVisible();
    await expect(page.locator("text=Tech-Savvy")).toBeVisible();
  });

  test("should navigate to download page", async ({ page }) => {
    await page.click('a[href="/download"]');
    await expect(page).toHaveURL("/download");
    await expect(page.locator("h1")).toContainText("Download Flopram");
  });

  test("should navigate to features page", async ({ page }) => {
    await page.click('a[href="/features"]');
    await expect(page).toHaveURL("/features");
    await expect(page.locator("h1")).toContainText("Features");
  });
});

test.describe("Download Page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/download");
  });

  test("should load without errors", async ({ page }) => {
    await expect(page.locator("h1")).toContainText("Download Flopram");
  });

  test("should show platform cards", async ({ page }) => {
    await expect(page.locator("text=iOS")).toBeVisible();
    await expect(page.locator("text=Android")).toBeVisible();
    await expect(page.locator("text=Windows")).toBeVisible();
    await expect(page.locator("text=macOS")).toBeVisible();
    await expect(page.locator("text=Linux")).toBeVisible();
    await expect(page.locator("text=Web")).toBeVisible();
  });

  test("should have system requirements accordion", async ({ page }) => {
    await expect(page.locator("text=System Requirements")).toBeVisible();
    await page.click('button:has-text("iOS")');
    await expect(page.locator("text=iOS 14+ / iPadOS 14+")).toBeVisible();
  });

  test("should have QR codes section", async ({ page }) => {
    await expect(page.locator("text=Quick phone install")).toBeVisible();
  });
});

test.describe("Features Page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/features");
  });

  test("should load without errors", async ({ page }) => {
    await expect(page.locator("h1")).toContainText("Features");
  });
});

test.describe("Mobile Responsiveness", () => {
  test("should adapt to mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    
    // Check mobile bottom nav exists
    await expect(page.locator('button:has-text("Chats")')).toBeVisible();
  });

  test("download page should be scrollable on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/download");
    const body = page.locator("body");
    const scrollHeight = await body.evaluate((el) => el.scrollHeight);
    const clientHeight = await body.evaluate((el) => el.clientHeight);
    expect(scrollHeight).toBeGreaterThan(clientHeight);
  });
});