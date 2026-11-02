import { NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy, providerReportPolicy } from "./security-policy";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const development = process.env.NODE_ENV === "development";
  const providerPolicy = providerReportPolicy(nonce, development);
  const policy = process.env.CSP_ENFORCE_PROVIDER_POLICY === "1"
    ? providerPolicy : contentSecurityPolicy(nonce, development);
  const headers = new Headers(request.headers);
  // Overwrite caller-supplied values; the client cannot choose its nonce or CSP.
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Content-Security-Policy-Report-Only", providerPolicy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/).*)"],
};
