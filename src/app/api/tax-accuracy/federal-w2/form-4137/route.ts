import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import {
  saveFederalForm4137FactsSchema,
  type FederalForm4137RecipientFactsBody,
} from '@/schemas/federal-form-4137.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';
import type { Database, Json } from '@/types/database';

export const dynamic = 'force-dynamic';

const taxYearQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((value) => value === 2024 || value === 2025 || value === 2026, {
    message: 'Form 4137 fact intake supports 2024, 2025, and provisional 2026 tax-year facts.',
  }),
});

function employerCoverageBlockers(
  w2Rows: readonly Pick<Database['public']['Tables']['tax_w2_records']['Row'], 'recipient' | 'employer_id'>[],
  records: readonly FederalForm4137RecipientFactsBody[],
): readonly string[] {
  const expected: Record<'primary' | 'spouse', Set<string>> = { primary: new Set(), spouse: new Set() };
  for (const row of w2Rows) expected[row.recipient].add(row.employer_id);
  const blockers: string[] = [];
  for (const recipient of ['primary', 'spouse'] as const) {
    const employerIds = expected[recipient];
    if (employerIds.size === 0) continue;
    const record = records.find((candidate) => candidate.recipient === recipient);
    if (!record) {
      blockers.push(`Form 4137 facts are required for ${recipient}.`);
      continue;
    }
    const supplied = new Set(record.employers.map((employer) => employer.employerId));
    for (const employerId of employerIds) {
      if (!supplied.has(employerId)) blockers.push(`Form 4137 facts are missing for ${recipient} employer ${employerId}.`);
    }
    for (const employerId of supplied) {
      if (!employerIds.has(employerId)) blockers.push(`Form 4137 employer ${employerId} has no matching Form W-2 record.`);
    }
  }
  for (const record of records) {
    if (expected[record.recipient].size === 0 && record.employers.length > 0) {
      blockers.push(`Form 4137 employer facts for ${record.recipient} do not match a saved Form W-2.`);
    }
  }
  return blockers;
}

function activeW2Rows(
  rows: readonly Pick<
    Database['public']['Tables']['tax_w2_records']['Row'],
    'id' | 'corrects_w2_id' | 'recipient' | 'employer_id'
  >[],
) {
  const supersededIds = new Set(rows.flatMap((row) => row.corrects_w2_id ? [row.corrects_w2_id] : []));
  return rows.filter((row) => !supersededIds.has(row.id));
}

function activeW2EmployerCoverage(
  rows: readonly Pick<
    Database['public']['Tables']['tax_w2_records']['Row'],
    'id' | 'corrects_w2_id' | 'recipient' | 'employer_id'
  >[],
) {
  const uniqueEmployers = new Map<string, { recipient: 'primary' | 'spouse'; employerId: string }>();
  for (const row of activeW2Rows(rows)) {
    uniqueEmployers.set(`${row.recipient}:${row.employer_id}`, {
      recipient: row.recipient,
      employerId: row.employer_id,
    });
  }
  return [...uniqueEmployers.values()];
}

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: taxYearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const [factsResult, w2Result] = await Promise.all([
      supabase
        .from('tax_form_4137_recipient_facts')
        .select('*')
        .eq('tax_profile_id', profile.taxProfileId)
        .eq('tax_year', payload.taxYear)
        .order('recipient'),
      supabase
        .from('tax_w2_records')
        .select('id,corrects_w2_id,recipient,employer_id')
        .eq('tax_profile_id', profile.taxProfileId),
    ]);
    if (factsResult.error) throw factsResult.error;
    if (w2Result.error) throw w2Result.error;
    const records = (factsResult.data ?? []).map((row: Database['public']['Tables']['tax_form_4137_recipient_facts']['Row']) => ({
      recipient: row.recipient,
      rrtaCompensationCents: row.rrta_compensation_cents,
      employers: row.employers,
      dataSource: row.data_source,
    }));
    return NextResponse.json(
      {
        taxYear: payload.taxYear,
        records,
        factRecordIds: Object.fromEntries((factsResult.data ?? []).map((row: Database['public']['Tables']['tax_form_4137_recipient_facts']['Row']) => [row.recipient, row.id])),
        employers: activeW2EmployerCoverage(w2Result.data ?? []),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: saveFederalForm4137FactsSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const { data: w2Data, error: w2Error } = await supabase
      .from('tax_w2_records')
      .select('id,corrects_w2_id,recipient,employer_id')
      .eq('tax_profile_id', profile.taxProfileId);
    if (w2Error) throw w2Error;

    const blockers = employerCoverageBlockers(activeW2Rows(w2Data ?? []), payload.records);
    if (blockers.length > 0) {
      return NextResponse.json(
        { status: 'needs_review', blockers },
        { status: 422, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    const records = payload.records.map((record) => ({ ...record }));
    const { data, error } = await supabase.rpc('save_tax_form_4137_recipient_facts', {
      p_tax_profile_id: profile.taxProfileId,
      p_records: records as unknown as Json,
    });
    if (error) throw error;

    return NextResponse.json(
      { taxYear: payload.taxYear, records: data ?? [], savedRecipientCount: data?.length ?? 0 },
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);
