import { internalLink, externalLink } from "../lib/safe-links";
import { contentSecurityPolicy } from "../../security-policy";

test.each(["javascript:alert(1)", "//evil.test", "/\\evil.test", "/%5cevil.test", "/%2fevil.test", "/%0aevil", "/%ZZ"])("rejects unsafe internal target %s", target => {
  expect(internalLink(target)).toBeNull();
});
test("preserves safe internal routes and query strings", () => {
  expect(internalLink("/posts/detail?id=12")).toBe("/posts/detail?id=12");
});
test.each(["javascript:alert(1)", "data:text/html,test", "https://user:pass@evil.test", "https://good.test\\@evil.test"])("rejects unsafe news target %s", target => {
  expect(externalLink(target)).toBeNull();
});
test("HTTPS news URL is allowed", () => expect(externalLink("https://news.example.test/article")).toBe("https://news.example.test/article"));
test("production scripts require nonce and do not allow inline handlers or eval", () => {
  const policy = contentSecurityPolicy("test-nonce");
  const script = policy.split(";").find(item => item.trim().startsWith("script-src "))!;
  expect(script).toContain("'nonce-test-nonce'");
  expect(script).toContain("'strict-dynamic'");
  expect(script).not.toMatch(/unsafe-inline|unsafe-eval/);
  expect(policy).toContain("script-src-attr 'none'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("object-src 'none'");
});
