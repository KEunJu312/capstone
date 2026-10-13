import { test, expect } from "@playwright/test";

test("모여용 홈 화면이 정상적으로 열린다", async ({ page }) => {
  const response = await page.goto("/");

  expect(response).not.toBeNull();
  expect(response!.status()).toBe(200);

  await expect(page.locator("body")).not.toBeEmpty();

  const bodyText = await page.locator("body").innerText();

  expect(bodyText).not.toMatch(
    /Module not found|Build Error|Internal Server Error/i
  );

  await page.screenshot({
    path: "../docs/testing/screenshots/home.png",
    fullPage: true,
  });
});

test("로그인 화면이 정상적으로 열린다", async ({ page }) => {
  const response = await page.goto("/login");

  expect(response).not.toBeNull();
  expect(response!.status()).toBe(200);

  await expect(page.locator("body")).toContainText("로그인");
  await expect(page.locator("input").first()).toBeVisible();

  await page.screenshot({
    path: "../docs/testing/screenshots/login.png",
    fullPage: true,
  });
});