type PublicSupabaseEnvironment = Record<string, string | undefined>;

// Next.js only replaces direct `process.env.NEXT_PUBLIC_*` property access in
// browser bundles. Passing the process.env object and looking up keys
// dynamically leaves the client with an empty config even when .env.local was
// loaded by the dev server.
const buildTimePublicEnvironment: PublicSupabaseEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

export interface SupabasePublicConfig {
  url: string;
  key: string;
}

/**
 * Resolves the browser-safe Supabase connection details shared by the browser,
 * Server Components, Route Handlers, and the Next.js proxy.
 *
 * A publishable key is preferred for new projects. The legacy anon-key fallback
 * remains intentional so existing deployments keep working while their keys are
 * rotated. Neither option is a service-role key.
 */
export function getSupabasePublicConfig(
  environment: PublicSupabaseEnvironment = buildTimePublicEnvironment,
): SupabasePublicConfig {
  const url = environment.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL is missing. Set it in the root .env.local before local development or in the hosting environment before the production build.',
    );
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Unsupported Supabase URL protocol.');
    }
  } catch {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must be a valid HTTP(S) URL.');
  }

  if (!key) {
    throw new Error(
      'A Supabase public key is missing. Set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY before the build.',
    );
  }

  return { url, key };
}

/** Utility retained for existing callers that only need environment validation. */
export function validateSupabaseEnv(): void {
  getSupabasePublicConfig();
}
