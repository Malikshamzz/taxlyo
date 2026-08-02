import { NextResponse, type NextRequest } from "next/server";
import { sanitizeRedirectPath } from "@/lib/env/site-url";
import { updateSession } from "@/services/supabase/middleware";
import {
  canAccessAdminPath,
  getAdminRole,
  getRoleDefaultPath,
} from "@/lib/auth/admin-rbac";

const PROTECTED_ROUTES = [
  "/dashboard",
  "/admin",
  "/ms-admin",
  "/settings",
  "/tax-returns",
  "/documents",
  "/income",
  "/assets",
  "/deductions",
  "/payments",
  "/reports",
  "/support",
  "/simulations",
  "/state-compare",
  "/onboarding",
];

const AUTH_REDIRECT_ROUTES = [
  "/auth/login",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/email-recovery",
  "/auth/verify-email",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/verify-email",
];

const SESSION_CACHE_HEADERS = ["cache-control", "expires", "pragma"];

function matchesRoute(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

function copySessionResponse(source: NextResponse, target: NextResponse) {
  source.cookies.getAll().forEach(({ name, value, ...options }) => {
    target.cookies.set(name, value, options);
  });

  SESSION_CACHE_HEADERS.forEach((header) => {
    const value = source.headers.get(header);
    if (value) target.headers.set(header, value);
  });
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtectedRoute = PROTECTED_ROUTES.some((route) => matchesRoute(pathname, route));

  try {
    const { response, user } = await updateSession(request);

    let redirectUrl: URL | null = null;
    const isAuthRedirectRoute = AUTH_REDIRECT_ROUTES.some((route) => matchesRoute(pathname, route));

    if (isProtectedRoute && !user) {
      redirectUrl = new URL("/auth/login", request.url);
      redirectUrl.searchParams.set("redirect", sanitizeRedirectPath(`${pathname}${search}`));
    } else if (isAuthRedirectRoute && user) {
      const nextPath = sanitizeRedirectPath(request.nextUrl.searchParams.get("redirect"), "/dashboard");
      redirectUrl = new URL(nextPath, request.url);
    } else if ((pathname.startsWith('/admin') || pathname.startsWith('/ms-admin')) && user) {
      // Admin RBAC Check
      const role = getAdminRole(user);
      if (!role) {
        redirectUrl = new URL('/dashboard', request.url);
      } else {
        if (!canAccessAdminPath(role, pathname)) {
          const defaultPath = getRoleDefaultPath(role);
          redirectUrl = new URL(defaultPath, request.url);
        }
      }
    }

    if (redirectUrl) {
      const redirectResponse = NextResponse.redirect(redirectUrl);
      copySessionResponse(response, redirectResponse);
      return redirectResponse;
    }

    return response;
  } catch (error) {
    console.error("Proxy error:", error);
    if (isProtectedRoute) {
      const redirectUrl = new URL('/auth/login', request.url);
      redirectUrl.searchParams.set('redirect', sanitizeRedirectPath(`${pathname}${search}`));
      return NextResponse.redirect(redirectUrl);
    }
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|manifest.webmanifest|robots.txt|sitemap.xml|icons/|screenshots/|sw.js|taxlyo-app-sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
