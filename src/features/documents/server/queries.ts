'use server';

import { createClient } from '@/services/supabase/server';
import { logger } from '@/lib/logger';
import type { Document } from '@/types/database';

export interface DocumentListResult {
  documents: Document[];
  error: string | null;
}

function toSafeDocumentError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) {
    return String((error as { message?: unknown }).message);
  }
  return 'Document records are temporarily unavailable.';
}

export async function getDocumentsForPage(): Promise<DocumentListResult> {
  try {
    return {
      documents: await getDocuments(),
      error: null,
    };
  } catch (error) {
    logger.error('[Documents] Failed to render document vault.', {
      error: toSafeDocumentError(error),
    });

    return {
      documents: [],
      error: 'Document records are temporarily unavailable. Uploads are paused until the vault connection recovers.',
    };
  }
}

export async function getDocuments() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function getDocumentById(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (error) throw error;
  return data;
}
