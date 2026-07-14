import { NextResponse, type NextRequest } from "next/server";
import { sanitizeRedirectPath } from "@/lib/env/site-url";
import { createClient } from "@/services/supabase/server";
import { ensureUserProfile } from "@/features/auth/server/profile-bootstrap";

const RESET_PASSWORD_PATH = "/auth/reset-password";
const LOGIN_PATH = "/auth/login";

function getFailurePath(nextPath: string) {
  return nextPath.startsWith(RESET_PASSWORD_PATH) ? RESET_PASSWORD_PATH : LOGIN_PATH;
}

function redirectWithAuthError(requestUrl: URL, path: string, message: string) {
  const redirectUrl = new URL(path, requestUrl.origin);
  redirectUrl.searchParams.set("error", message);

  const response = NextResponse.redirect(redirectUrl);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}

export async function handleAuthCallback(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const error = requestUrl.searchParams.get("error_description") ?? requestUrl.searchParams.get("error");
  const nextPath = sanitizeRedirectPath(requestUrl.searchParams.get("next"), "/dashboard");
  const failurePath = getFailurePath(nextPath);

  if (error) {
    return redirectWithAuthError(requestUrl, failurePath, error);
  }

  if (!code) {
    return redirectWithAuthError(
      requestUrl,
      failurePath,
      "This sign-in link is invalid or has already been used.",
    );
  }

  const supabase = await createClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    return redirectWithAuthError(
      requestUrl,
      failurePath,
      exchangeError.message || "This sign-in link is invalid or has expired.",
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    try {
      await ensureUserProfile(supabase, user);
    } catch (profileError) {
      console.error('[Auth] Profile bootstrap after callback failed:', profileError);
    }
  }

  const redirectUrl = new URL(nextPath, requestUrl.origin);
  const response = NextResponse.redirect(redirectUrl);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}
