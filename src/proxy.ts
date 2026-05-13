import { type NextRequest, NextResponse } from "next/server";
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
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
];

export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const { pathname } = request.nextUrl;

  // Redirect unauthenticated users away from protected routes
  if (PROTECTED_ROUTES.some((route) => pathname.startsWith(route)) && !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Redirect authenticated users away from auth routes
  if (AUTH_ROUTES.some((route) => pathname.startsWith(route)) && user) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Admin route protection
  // TODO: Check user role from profile/claims
  // if (pathname.startsWith('/admin') && user?.role !== 'admin') {
  //   return NextResponse.redirect(new URL('/dashboard', request.url));
  // }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/|screenshots/|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
