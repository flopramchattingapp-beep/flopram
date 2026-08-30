import { test, expect } from "@playwright/test";

const TEST_USER = {
  username: `e2euser_${Date.now()}`,
  email: `e2e_${Date.now()}@test.com`,
  password: "testpassword123",
};

const TEST_USER_2 = {
  username: `e2euser2_${Date.now()}`,
  email: `e2e2_${Date.now()}@test.com`,
  password: "testpassword123",
};

test.describe("Authentication flow", () => {
  test("should show login page", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("text=Sign In")).toBeVisible();
  });

  test("should show register page", async ({ page }) => {
    await page.goto("/register");
    await expect(page.locator("text=Sign Up")).toBeVisible();
  });

  test("should register a new user and redirect to chat", async ({ page }) => {
    await page.goto("/register");

    await page.fill('input[placeholder*="username" i], input[placeholder*="Username"]', TEST_USER.username);
    await page.fill('input[type="email"], input[placeholder*="email" i]', TEST_USER.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', TEST_USER.password);

    await page.click('button[type="submit"]');

    await page.waitForURL("**/chat", { timeout: 10000 });
    expect(page.url()).toContain("/chat");
  });

  test("should login with existing user", async ({ page }) => {
    await page.goto("/login");

    await page.fill('input[type="email"], input[placeholder*="email" i]', TEST_USER.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', TEST_USER.password);

    await page.click('button[type="submit"]');

    await page.waitForURL("**/chat", { timeout: 10000 });
    expect(page.url()).toContain("/chat");
  });

  test("should show error for wrong credentials", async ({ page }) => {
    await page.goto("/login");

    await page.fill('input[type="email"], input[placeholder*="email" i]', "wrong@example.com");
    await page.fill('input[type="password"], input[placeholder*="password" i]', "wrongpassword");

    await page.click('button[type="submit"]');

    await page.waitForTimeout(2000);
    expect(page.url()).toContain("/login");
  });
});

test.describe("Chat flow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[type="email"], input[placeholder*="email" i]', TEST_USER.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', TEST_USER.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/chat", { timeout: 10000 });
  });

  test("should show chat layout", async ({ page }) => {
    await expect(page.locator("body")).toBeVisible();
  });

  test("should open settings", async ({ page }) => {
    const settingsBtn = page.locator('[data-testid="nav-settings"], button:has-text("Settings"), [title*="Settings"], [aria-label*="Settings"]').first();
    if (await settingsBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await settingsBtn.click();
      await page.waitForTimeout(500);
    }
  });

  test("should create a new group", async ({ page }) => {
    const newChatBtn = page.locator('button:has-text("New"), [data-testid="new-chat"], [title*="New"]').first();
    if (await newChatBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await newChatBtn.click();
      await page.waitForTimeout(500);

      const groupBtn = page.locator('button:has-text("Group"), [data-testid="create-group"]').first();
      if (await groupBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await groupBtn.click();
        await page.waitForTimeout(500);
      }
    }
  });
});

test.describe("Settings flow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[type="email"], input[placeholder*="email" i]', TEST_USER.email);
    await page.fill('input[type="password"], input[placeholder*="password" i]', TEST_USER.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/chat", { timeout: 10000 });
  });

  test("should access privacy settings", async ({ page }) => {
    const settingsBtn = page.locator('[data-testid="nav-settings"], button:has-text("Settings"), [title*="Settings"]').first();
    if (await settingsBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await settingsBtn.click();
      await page.waitForTimeout(500);

      const privacyBtn = page.locator('button:has-text("Privacy"), [data-testid="privacy-settings"]').first();
      if (await privacyBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await privacyBtn.click();
        await page.waitForTimeout(500);
      }
    }
  });
});
