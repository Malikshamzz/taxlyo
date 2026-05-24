const LOCAL_DEV_URL = "http://localhost:3000";
const LOCALHOST_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const BLOCKED_REDIRECT_PREFIXES = ["/auth/callback", "/api/auth/callback"];

type BaseUrlSource = string | URL | null | undefined;

function normalizeBaseUrl(value: BaseUrlSource) {
  if (!value) return null;

  const rawValue = value instanceof URL ? value.origin : value.trim();
  if (!rawValue) return null;

  const withProtocol = /^https?:\/\//i.test(rawValue) ? rawValue : `https://${rawValue}`;
  const parsed = new URL(withProtocol);

  return parsed.origin.replace(/\/$/, "");
}

function getVercelDeploymentUrl() {
  return (
    process.env.VERCEL_URL ??
    process.env.NEXT_PUBLIC_VERCEL_URL ??
    process.env.VERCEL_PROJECT_PRODUCTION_URL ??
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
  );
}

export function getBaseUrl(requestUrl?: BaseUrlSource) {
  if (typeof window !== "undefined" && window.location?.origin) {
    return normalizeBaseUrl(window.location.origin) ?? LOCAL_DEV_URL;
  }

  const deploymentUrl = normalizeBaseUrl(getVercelDeploymentUrl());
  const configuredPublicUrl =
    normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL) ??
    normalizeBaseUrl(process.env.NEXT_PUBLIC_SITE_URL);
  const configuredUrl =
    (process.env.VERCEL_ENV === "preview" ? deploymentUrl : null) ??
    configuredPublicUrl ??
    deploymentUrl ??
    normalizeBaseUrl(requestUrl);

  if (configuredUrl) {
    return configuredUrl;
  }

  if (process.env.NODE_ENV !== "production") {
    return normalizeBaseUrl(process.env.PORT ? `http://localhost:${process.env.PORT}` : LOCAL_DEV_URL) ?? LOCAL_DEV_URL;
  }

  throw new Error("A production base URL is required. Set NEXT_PUBLIC_APP_URL or NEXT_PUBLIC_SITE_URL.");
}

export function sanitizeRedirectPath(value: unknown, fallback = "/dashboard") {
  if (typeof value !== "string") return fallback;

  const trimmed = value.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return fallback;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://taxlayer.local");
    if (parsed.origin !== "https://taxlayer.local") return fallback;

    const safePath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (BLOCKED_REDIRECT_PREFIXES.some((prefix) => safePath.startsWith(prefix))) {
      return fallback;
    }

    return safePath;
  } catch {
    return fallback;
  }
}

export function isLocalBaseUrl(value: BaseUrlSource) {
  const normalized = normalizeBaseUrl(value);
  return normalized ? LOCALHOST_PATTERN.test(normalized) : false;
}

export function getAuthCallbackUrl(next = "/dashboard", requestUrl?: BaseUrlSource) {
  const callbackUrl = new URL("/auth/callback", getBaseUrl(requestUrl));
  callbackUrl.searchParams.set("next", sanitizeRedirectPath(next));
  return callbackUrl.toString();
}

export function getResetPasswordUrl(requestUrl?: BaseUrlSource) {
  return getAuthCallbackUrl("/auth/reset-password", requestUrl);
}
