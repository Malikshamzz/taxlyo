'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/services/supabase/client';
import type { User, Session } from '@supabase/supabase-js';

// We import the Database type. We use `any` if the type isn't fully set up yet, 
// but assuming Database is properly generated:
import type { Database } from '@/types/database';

type Profile = Database['public']['Tables']['profiles']['Row'];

/**
 * Custom React hook to retrieve the current Supabase auth user, session, profile, and loading state.
 *
 * @returns An object containing:
 *  - `user`: The authenticated Supabase user object or null.
 *  - `profile`: The user profile data from the profiles table or null.
 *  - `session`: The current active session or null.
 *  - `isLoading`: Boolean indicating if the authentication state is still loading.
 *  - `isAuthenticated`: Boolean indicating if the user is authenticated.
 *  - `isOnboarded`: Boolean indicating if the user has completed the onboarding flow.
 */
export function useUser() {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let mounted = true;

    async function getSessionAndProfile() {
      setIsLoading(true);
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        
        if (sessionError) throw sessionError;
        
        if (mounted) {
          setSession(session);
          setUser(session?.user ?? null);
        }

        if (session?.user) {
          const { data: profileData, error: profileError } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();

          if (!profileError && mounted) {
            setProfile(profileData);
          }
        }
      } catch (error) {
        console.error('Error fetching user session/profile:', error);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    getSessionAndProfile();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, newSession) => {
        if (mounted) {
          setSession(newSession);
          setUser(newSession?.user ?? null);
          
          if (newSession?.user) {
            const { data: profileData } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', newSession.user.id)
              .single();
              
            setProfile(profileData);
          } else {
            setProfile(null);
          }
          setIsLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const isOnboarded = useMemo(() => {
    return profile?.onboarding_completed === true || profile?.onboarding_status === 'completed';
  }, [profile]);

  return {
    user,
    profile,
    session,
    isLoading,
    isAuthenticated: !!user,
    isOnboarded,
  };
}
