export function contentSecurityPolicy(nonce: string, development = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    // Existing React/Kakao inline layout styles need this; scripts do not get unsafe-inline.
    "style-src 'self' 'unsafe-inline' https:",
    "img-src 'self' https: data: blob:" + (development ? " http:" : ""),
    "font-src 'self' https: data:",
    // Third-party identity/map SDKs use multiple provider endpoints and frames.
    "connect-src 'self' https:" + (development ? " http: ws: wss:" : ""),
    "frame-src https:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self' https:",
    "frame-ancestors 'none'",
  ].join("; ");
}

// Stage provider restrictions in report-only mode until real identity/map flows
// are verified. Never silently break an identity provider to tighten a header.
export function providerReportPolicy(nonce: string, development = false): string {
  const allowed = (name: string, defaults: string[]) => {
    const extra = (process.env[name] || "").split(/\s+/).filter(Boolean);
    return [...defaults, ...extra].filter(value => /^https:\/\/(?:\*\.)?[a-z0-9.-]+(?::\d+)?$/i.test(value)).join(" ");
  };
  let api = "";
  try { api = new URL(process.env.NEXT_PUBLIC_API_URL || "").origin; } catch { /* optional in local builds */ }
  const connect = allowed("CSP_CONNECT_ORIGINS", [api, "https://*.kakao.com", "https://*.daum.net", "https://*.portone.io"]);
  const frames = allowed("CSP_FRAME_ORIGINS", ["https://*.portone.io"]);
  return contentSecurityPolicy(nonce, development)
    .replace(/connect-src [^;]+/, `connect-src 'self' ${connect}${development ? " http: ws: wss:" : ""}`)
    .replace(/frame-src [^;]+/, `frame-src 'self' ${frames}`)
    .replace(/form-action [^;]+/, "form-action 'self'");
}
