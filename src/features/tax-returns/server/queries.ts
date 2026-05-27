'use server';

import { createClient } from '@/services/supabase/server';
import { logger } from '@/lib/logger';
import type { TaxReturn } from '../types';

/**
 * Server-side queries for tax returns.
 * Read-only data fetching — no mutations.
 */

export interface TaxReturnListResult {
  taxReturns: TaxReturn[];
  error: string | null;
}

function toSafeTaxReturnError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) {
    return String((error as { message?: unknown }).message);
  }
  return 'Tax return records are temporarily unavailable.';
}

export async function getTaxReturnsForPage(): Promise<TaxReturnListResult> {
  try {
    return {
      taxReturns: await getTaxReturns(),
      error: null,
    };
  } catch (error) {
    logger.error('[TaxReturns] Failed to render tax return history.', {
      error: toSafeTaxReturnError(error),
    });

    return {
      taxReturns: [],
      error: 'Tax return history is temporarily unavailable. Your dashboard is still safe to use.',
    };
  }
}

export async function getTaxReturns(): Promise<TaxReturn[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data, error } = await supabase
    .from('tax_returns')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function getTaxReturnById(id: string): Promise<TaxReturn> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data, error } = await supabase
    .from('tax_returns')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (error) throw error;
  return data;
}
