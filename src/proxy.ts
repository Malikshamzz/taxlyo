import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/services/supabase/middleware";

const PROTECTED_ROUTES = [
  "/dashboard",
  "/admin",
  "/settings",
  "/tax-returns",
  "/documents",
  "/income",
  "/deductions",
  "/payments",
  "/reports",
  "/support",
];

const AUTH_ROUTES = [
  "/auth/login",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/reset-password",
];

export async function proxy(request: NextRequest) {
  try {
    const { response, user } = await updateSession(request);
    const { pathname } = request.nextUrl;

    if (PROTECTED_ROUTES.some((route) => pathname.startsWith(route)) && !user) {
      const loginUrl = new URL("/auth/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }

    if (AUTH_ROUTES.some((route) => pathname.startsWith(route)) && user) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    return response;
  } catch (error) {
    console.error("Proxy error:", error);
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|manifest.webmanifest|robots.txt|sitemap.xml|icons/|screenshots/|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
