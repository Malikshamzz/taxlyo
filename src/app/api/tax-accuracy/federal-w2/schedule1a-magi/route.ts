import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import {
  saveSchedule1AMagiFactsSchema,
  schedule1AMagiTaxYearQuerySchema,
} from '@/schemas/federal-schedule1a-magi.schemas';
import { loadFullProfile } from '@/services/profile/profile.service';

export const dynamic = 'force-dynamic';

const SELECTED_FIELDS = 'id,tax_profile_id,tax_year,puerto_rico_excluded_income_cents,form2555_line45_cents,form2555_line50_cents,form4563_line15_cents,created_at,updated_at';

function responseFacts(row: {
  puerto_rico_excluded_income_cents: number | null;
  form2555_line45_cents: number | null;
  form2555_line50_cents: number | null;
  form4563_line15_cents: number | null;
}) {
  return {
    puertoRicoExcludedIncomeCents: row.puerto_rico_excluded_income_cents,
    form2555Line45Cents: row.form2555_line45_cents,
    form2555Line50Cents: row.form2555_line50_cents,
    form4563Line15Cents: row.form4563_line15_cents,
  };
}

function factResponse(taxYear: 2025 | 2026, facts: ReturnType<typeof responseFacts>, sourceRecordId: string | null) {
  const unresolvedFields = Object.entries(facts)
    .filter(([, value]) => value === null)
    .map(([field]) => field);
  return {
    taxYear,
    status: 'reported_needs_review' as const,
    calculationPermitted: false as const,
    draftOnly: taxYear === 2026,
    completion: unresolvedFields.length === 0 ? 'all_fields_reported' as const : 'unresolved_fields' as const,
    unresolvedFields,
    sourceRecordId,
    facts,
  };
}

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: schedule1AMagiTaxYearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    let data;
    if (payload.taxYear === 2025) {
      const result = await supabase
        .from('tax_phase2_schedule1a_magi_facts')
        .select(SELECTED_FIELDS)
        .eq('tax_profile_id', profile.taxProfileId)
        .maybeSingle();
      if (result.error) throw result.error;
      data = result.data;
    } else {
      const result = await supabase
        .from('tax_phase2_schedule1a_2026_magi_facts')
        .select(SELECTED_FIELDS)
        .eq('tax_profile_id', profile.taxProfileId)
        .maybeSingle();
      if (result.error) throw result.error;
      data = result.data;
    }

    const facts = data
      ? responseFacts(data)
      : {
          puertoRicoExcludedIncomeCents: null,
          form2555Line45Cents: null,
          form2555Line50Cents: null,
          form4563Line15Cents: null,
        };
    return NextResponse.json(
      factResponse(payload.taxYear, facts, data?.id ?? null),
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: saveSchedule1AMagiFactsSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const row = {
        tax_profile_id: profile.taxProfileId,
        tax_year: payload.taxYear,
        puerto_rico_excluded_income_cents: payload.facts.puertoRicoExcludedIncomeCents,
        form2555_line45_cents: payload.facts.form2555Line45Cents,
        form2555_line50_cents: payload.facts.form2555Line50Cents,
        form4563_line15_cents: payload.facts.form4563Line15Cents,
      };
    let data;
    if (payload.taxYear === 2025) {
      const result = await supabase
        .from('tax_phase2_schedule1a_magi_facts')
        .upsert(row, { onConflict: 'tax_profile_id' })
        .select(SELECTED_FIELDS)
        .single();
      if (result.error) throw result.error;
      data = result.data;
    } else {
      const result = await supabase
        .from('tax_phase2_schedule1a_2026_magi_facts')
        .upsert(row, { onConflict: 'tax_profile_id' })
        .select(SELECTED_FIELDS)
        .single();
      if (result.error) throw result.error;
      data = result.data;
    }

    return NextResponse.json(
      factResponse(payload.taxYear, responseFacts(data), data.id),
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);
