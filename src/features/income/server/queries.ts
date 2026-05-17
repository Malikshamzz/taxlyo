'use server';

import { createClient } from '@/services/supabase/server';

export async function getIncomeEntries() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  // TODO: query income table when created
  return [];
}
