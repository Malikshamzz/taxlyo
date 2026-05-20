// src/services/supabase/validate.ts

/**
 * Utility to ensure required Supabase environment variables are set.
 * Throws a clear error during server‑side execution if missing.
 */
export function validateSupabaseEnv(): void {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is missing. Please set it in .env.local');
  }
  if (!anonKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is missing. Please set it in .env.local');
  }
}
