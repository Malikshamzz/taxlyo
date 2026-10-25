import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import {
  saveFederalForm8919FactsSchema,
  federalForm8919RecipientFactsSchema,
  type FederalForm8919RecipientFacts,
} from '@/schemas/federal-form-8919.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';
import type { Database, Json } from '@/types/database';

export const dynamic = 'force-dynamic';

const taxYearQuerySchema = z.object({ taxYear: z.coerce.number().int().refine((value) => value === 2024 || value === 2025 || value === 2026) });

type StoredForm8919Row = Database['public']['Tables']['tax_form_8919_recipient_facts']['Row'];

function parseStoredRecipientFacts(row: StoredForm8919Row): FederalForm8919RecipientFacts | null {
  const parsed = federalForm8919RecipientFactsSchema.safeParse({
    recipient: row.recipient,
    filingStatus: row.filing_status,
    employers: row.employers,
    dataSource: row.data_source,
  });
  return parsed.success ? parsed.data : null;
}

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: taxYearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const { data, error } = await supabase
      .from('tax_form_8919_recipient_facts')
      .select('*')
      .eq('tax_profile_id', profile.taxProfileId)
      .eq('tax_year', payload.taxYear)
      .order('recipient');
    if (error) throw error;

    const rows = (data ?? []) as StoredForm8919Row[];
    const records = rows.map(parseStoredRecipientFacts)
      .filter((record): record is FederalForm8919RecipientFacts => record !== null);
    return NextResponse.json(
      {
        taxYear: payload.taxYear,
        records,
        factIdsByRecipient: Object.fromEntries(rows.map((row) => [row.recipient, row.id])),
        invalidPersistedRecordCount: rows.length - records.length,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: saveFederalForm8919FactsSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const { data, error } = await supabase.rpc('save_tax_form_8919_recipient_facts', {
      p_tax_profile_id: profile.taxProfileId,
      p_records: payload.records as unknown as Json,
    });
    if (error) throw error;

    const savedRows = (data ?? []) as Array<{ readonly id: string; readonly recipient: string }>;
    return NextResponse.json(
      {
        taxYear: payload.taxYear,
        records: data ?? [],
        factIdsByRecipient: Object.fromEntries(savedRows.map((row) => [row.recipient, row.id])),
        savedRecipientCount: data?.length ?? 0,
      },
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);
