'use server';

import { createClient } from '@/services/supabase/server';
import { redirect } from 'next/navigation';

export async function logout() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error('Unable to sign out. Please retry.');
  }
  redirect('/auth/login');
}
