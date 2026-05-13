'use server';

import { createClient } from '@/services/supabase/server';

export async function getReportData(taxYear: number) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data, error } = await supabase
    .from('tax_returns')
    .select('*')
    .eq('user_id', user.id)
    .eq('tax_year', taxYear);

  if (error) throw error;
  return data;
}
