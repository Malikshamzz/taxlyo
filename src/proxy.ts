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
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
];

export async function proxy(request: NextRequest) {
  try {
    const { response, user } = await updateSession(request);
    const { pathname } = request.nextUrl;

    let redirectUrl: URL | null = null;

    if (PROTECTED_ROUTES.some((route) => pathname.startsWith(route)) && !user) {
      redirectUrl = new URL("/sign-in", request.url);
      redirectUrl.searchParams.set("redirect", pathname);
    } else if (AUTH_ROUTES.some((route) => pathname.startsWith(route)) && user) {
      redirectUrl = new URL("/dashboard", request.url);
    }

    if (redirectUrl) {
      const redirectResponse = NextResponse.redirect(redirectUrl);
      // Ensure cookies set by updateSession (e.g., token refresh) are preserved during redirect
      response.headers.getSetCookie().forEach((cookieStr) => {
        redirectResponse.headers.append("Set-Cookie", cookieStr);
      });
      return redirectResponse;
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
