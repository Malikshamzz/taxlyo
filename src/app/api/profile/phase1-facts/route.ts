import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { phase1TaxFactIntakeRequestSchema } from '@/schemas/phase1-tax-facts.schemas';
import { savePhase1TaxFactIntake } from '@/services/profile/phase1-tax-facts.service';
import { loadFullProfile } from '@/services/profile/profile.service';

export const dynamic = 'force-dynamic';

const identityOptionsQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2100),
}).strict();

/**
 * Returns owner-scoped names and dates only for linking reported coverage to
 * existing Phase 1 people. It does not return TINs or establish tax-family
 * membership.
 */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: identityOptionsQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const formatName = (person: {
      readonly firstName: string;
      readonly middleName: string | null;
      readonly lastName: string;
      readonly suffix: string | null;
      readonly dateOfBirth: string | null;
    }) => {
      const name = [person.firstName, person.middleName, person.lastName, person.suffix]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .join(' ');
      return `${name || 'Name not entered'}${person.dateOfBirth ? ` · DOB ${person.dateOfBirth}` : ' · DOB not entered'}`;
    };
    const identityOptions = [
      ...(profile.personal ? [{
        value: 'taxpayer',
        label: `Taxpayer · ${formatName(profile.personal)}`,
      }] : []),
      ...profile.household.members.map((member) => ({
        value: `household_member:${member.id}`,
        label: `${member.relationship.replaceAll('_', ' ')} · ${formatName(member)}`,
      })),
    ];

    return NextResponse.json({
      identityOptions,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

/**
 * Persists one owner/year-scoped Phase 1 fact patch. Inputs remain
 * taxpayer-reported, and the endpoint never accepts a review decision.
 */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: phase1TaxFactIntakeRequestSchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const result = await savePhase1TaxFactIntake(supabase, req.user.id, payload);
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
