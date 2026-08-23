import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { getSupabasePublicConfig } from './validate';

export function createClient() {
  const { url: supabaseUrl, key: supabaseKey } = getSupabasePublicConfig();

  return createBrowserClient<Database>(supabaseUrl, supabaseKey, {
    cookieOptions: {
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      persistSession: true,
    },
  });
}
