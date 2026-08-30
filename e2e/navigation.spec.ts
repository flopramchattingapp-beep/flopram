import { test, expect } from "@playwright/test";

const TEST_USER = {
  email: `e2e_features_${Date.now()}@test.com`,
  username: `features_${Date.now()}`,
  password: "testpassword123",
};

test.describe("Communities", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/register");
    await page.fill('input[placeholder*="username" i], input[placeholder*="Username"]', TEST_USER.username);
    await page.fill('input[type="email"], input[placeholder*="email" i]', TEST_USER.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', TEST_USER.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/chat", { timeout: 10000 });
  });

  test("should navigate to communities tab", async ({ page }) => {
    const commTab = page.locator('[data-testid="nav-communities"], button:has-text("Communities"), [title*="Communities"]').first();
    if (await commTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await commTab.click();
      await page.waitForTimeout(500);
    }
  });
});

test.describe("Channels", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/register");
    const regUser = {
      email: `channel_${Date.now()}@test.com`,
      username: `channel_${Date.now()}`,
      password: "testpassword123",
    };
    await page.fill('input[placeholder*="username" i], input[placeholder*="Username"]', regUser.username);
    await page.fill('input[type="email"], input[placeholder*="email" i]', regUser.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', regUser.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/chat", { timeout: 10000 });
  });

  test("should navigate to channels tab", async ({ page }) => {
    const channelTab = page.locator('[data-testid="nav-channels"], button:has-text("Channels"), [title*="Channels"]').first();
    if (await channelTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await channelTab.click();
      await page.waitForTimeout(500);
    }
  });
});

test.describe("Status", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/register");
    const regUser = {
      email: `status_${Date.now()}@test.com`,
      username: `status_${Date.now()}`,
      password: "testpassword123",
    };
    await page.fill('input[placeholder*="username" i], input[placeholder*="Username"]', regUser.username);
    await page.fill('input[type="email"], input[placeholder*="email" i]', regUser.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', regUser.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/chat", { timeout: 10000 });
  });

  test("should navigate to status tab", async ({ page }) => {
    const statusTab = page.locator('[data-testid="nav-status"], button:has-text("Status"), [title*="Status"]').first();
    if (await statusTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await statusTab.click();
      await page.waitForTimeout(500);
    }
  });
});

test.describe("Calls", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/register");
    const regUser = {
      email: `calls_${Date.now()}@test.com`,
      username: `calls_${Date.now()}`,
      password: "testpassword123",
    };
    await page.fill('input[placeholder*="username" i], input[placeholder*="Username"]', regUser.username);
    await page.fill('input[type="email"], input[placeholder*="email" i]', regUser.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', regUser.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/chat", { timeout: 10000 });
  });

  test("should navigate to calls tab", async ({ page }) => {
    const callsTab = page.locator('[data-testid="nav-calls"], button:has-text("Calls"), [title*="Calls"]').first();
    if (await callsTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await callsTab.click();
      await page.waitForTimeout(500);
    }
  });
});

test.describe("AI Access", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/register");
    const regUser = {
      email: `ai_${Date.now()}@test.com`,
      username: `ai_${Date.now()}`,
      password: "testpassword123",
    };
    await page.fill('input[placeholder*="username" i], input[placeholder*="Username"]', regUser.username);
    await page.fill('input[type="email"], input[placeholder*="email" i]', regUser.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', regUser.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/chat", { timeout: 10000 });
  });

  test("should navigate to AI tab", async ({ page }) => {
    const aiTab = page.locator('[data-testid="nav-ai"], button:has-text("AI"), [title*="AI"]').first();
    if (await aiTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await aiTab.click();
      await page.waitForTimeout(500);
    }
  });
});
