'use server';

import { createClient } from '@/services/supabase/server';

export async function getDeductions() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  // TODO: query deductions table when created
  return [];
}
