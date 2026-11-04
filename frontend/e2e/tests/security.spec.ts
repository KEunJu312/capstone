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
  expect(await page.evaluate(() => (window as Window & { __xssScript?: boolean }).__xssScript)).toBeUndefined();
  expect(await page.evaluate(() => (window as Window & { __xssHandler?: boolean }).__xssHandler)).toBeUndefined();
  const input = page.locator('input[type="email"]');
  await input.fill("local-test@example.invalid");
  await expect(input).toHaveValue("local-test@example.invalid");
  expect(await page.locator("script[nonce]").count()).toBeGreaterThan(0);
});

test("browser session keeps the credential out of JavaScript", async ({ page, baseURL }) => {
  const marker = "cookie-session.synthetic-marker";
  const secret = "synthetic-http-only-credential";
  let loginHeader = "", authorization: string | undefined;
  // API fixture only: real frontend and real browser cookie handling.
  await page.route(`${baseURL}/api-fixture/**`, async route => {
    const request = route.request(), path = new URL(request.url()).pathname.replace("/api-fixture", "");
    const cors = {"Access-Control-Allow-Origin": baseURL!, "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers":"content-type,x-browser-session", "Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
    if (request.method() === "OPTIONS") return route.fulfill({status:204,headers:cors});
    if (path === "/auth/login") {
      loginHeader = request.headers()["x-browser-session"];
      authorization = request.headers()["authorization"];
      return route.fulfill({json:{access_token:marker,token_type:"cookie"},headers:{...cors,
        "Set-Cookie":`moyeoyong-session=${secret}; HttpOnly; SameSite=Lax; Path=/`}});
    }
    if (path === "/users/me") return route.fulfill({json:{id:1,nickname:"테스트",region_id:1,is_admin:false},headers:cors});
    return route.fulfill({json: path === "/posts" || path === "/volunteers" ? {items:[]} : [],headers:cors});
  });
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('browser@example.test');
  await page.locator('input[type="password"]').fill('Synthetic-password-123!');
  await page.getByRole('button', {name:'로그인', exact:true}).click();
  await page.waitForURL(baseURL! + '/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).toBe(marker);
  expect(loginHeader).toBe('1');
  expect(authorization).toBeUndefined();
  const cookies = await page.context().cookies(baseURL!);
  expect(cookies.find(cookie => cookie.name === 'moyeoyong-session')?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain(secret);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(secret);
});
