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
