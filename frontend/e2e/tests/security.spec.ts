import { test, expect } from "@playwright/test";

test.beforeEach(async ({ baseURL }) => {
  if (!baseURL || !["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) throw new Error("Security browser fixtures require a local production build");
});

test("security nonce changes per response and attacker nonce is overwritten", async ({ request }) => {
  const first = await request.get("/", { headers: { "x-nonce": "attacker", "Content-Security-Policy": "script-src * 'unsafe-inline'" } });
  const second = await request.get("/");
  const a = first.headers()["content-security-policy"], b = second.headers()["content-security-policy"];
  expect(first.status()).toBe(200);
  expect(a).toContain("'strict-dynamic'");
  expect(a).not.toContain("attacker");
  expect(a).not.toBe(b);
  expect(first.headers()["x-frame-options"]).toBe("DENY");
  expect(first.headers()["cache-control"]).toContain("no-store");
  const nonce = a.match(/'nonce-([^']+)'/)![1];
  expect(await first.text()).toContain(`nonce="${nonce}"`);
});

test("security CSP blocks injected HTML scripts and event handlers while login hydrates", async ({ page }) => {
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
    if (route.request().resourceType() === "document") {
      const response = await route.fetch();
      const body = (await response.text()).replace("</head>", '<script>window.__xssScript=true</script></head>')
        .replace("</body>", '<img src="/nonexistent-xss-test" onerror="window.__xssHandler=true"></body>');
      return route.fulfill({ response, body });
    }
    return route.continue();
  });
  await page.goto("/login", { waitUntil: "networkidle" });
  expect(await page.evaluate(() => (window as any).__xssScript)).toBeUndefined();
  expect(await page.evaluate(() => (window as any).__xssHandler)).toBeUndefined();
  const input = page.locator('input[type="email"]');
  await input.fill("local-test@example.invalid");
  await expect(input).toHaveValue("local-test@example.invalid");
  expect(await page.locator("script[nonce]").count()).toBeGreaterThan(0);
});
