import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const INTERNAL_AT = "x-rambabu-cashier-at";
const INTERNAL_SIGNATURE = "x-rambabu-cashier-signature";

function configuredPath() {
  const raw = process.env.CASHIER_PATH?.trim();
  if (!raw) return null;
  const path = raw.startsWith("/") ? raw : `/${raw}`;
  const normalized = path.replace(/\/+$/, "");
  // Keep the private route out of framework, API, and public page namespaces.
  if (!normalized || normalized.includes("//") || /[?#\\\s]/.test(normalized)) return null;
  if (["/api", "/cashier", "/stamp", "/_next", "/assets"].some((reserved) => normalized === reserved || normalized.startsWith(`${reserved}/`))) return null;
  return normalized;
}

function signInternalRewrite(timestamp: string) {
  const secret = process.env.CASHIER_SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  return createHmac("sha256", secret).update(`cashier:${timestamp}`).digest("base64url");
}

function isInternalRewrite(request: NextRequest) {
  const timestamp = request.headers.get(INTERNAL_AT);
  const provided = request.headers.get(INTERNAL_SIGNATURE);
  if (!timestamp || !provided || !/^\d{13}$/.test(timestamp)) return false;
  if (Math.abs(Date.now() - Number(timestamp)) > 15_000) return false;
  const expected = signInternalRewrite(timestamp);
  if (!expected) return false;
  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

export function proxy(request: NextRequest) {
  const path = configuredPath();
  const pathname = request.nextUrl.pathname;
  if (pathname === "/cashier" || pathname.startsWith("/cashier/")) {
    return isInternalRewrite(request) ? NextResponse.next() : new NextResponse(null, { status: 404 });
  }
  if (path && pathname === path) {
    const timestamp = String(Date.now());
    const signature = signInternalRewrite(timestamp);
    if (!signature) return new NextResponse(null, { status: 404 });
    const headers = new Headers(request.headers);
    headers.set(INTERNAL_AT, timestamp);
    headers.set(INTERNAL_SIGNATURE, signature);
    return NextResponse.rewrite(new URL("/cashier", request.url), { request: { headers } });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/cashier", "/cashier/:path*", "/:path*"] };
