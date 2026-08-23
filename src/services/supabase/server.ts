import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from '@/types/database'
import { getSupabasePublicConfig } from './validate'

export async function createClient() {
  const cookieStore = await cookies()
  const { url: supabaseUrl, key: supabaseKey } = getSupabasePublicConfig()

  return createServerClient<Database>(
    supabaseUrl,
    supabaseKey,
    {
      cookieOptions: {
        path: '/',
        // Lax preserves CSRF protection while allowing PKCE email and OAuth
        // callback navigations to establish the refreshed session.
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options)
            })
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing sessions.
          }
        },
      },
    }
  )
}
