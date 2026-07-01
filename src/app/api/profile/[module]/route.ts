import { NextResponse } from 'next/server';
import { withApiSecurity } from '@/lib/api-security';
import { loadFullProfile, saveModule } from '@/services/profile/profile.service';
import { ProfileModuleName } from '@/types/profile.types';

const URL_TO_MODULE_MAP: Record<string, ProfileModuleName> = {
  personal: 'personal',
  filing: 'filing',
  household: 'household',
  income: 'income',
  business: 'business',
  assets: 'assets',
  investments: 'investments',
  rentals: 'rentals',
  'state-residency': 'state_residency',
  deductions: 'deductions',
  'special-situations': 'special_situations',
};

// Map ProfileModuleName (snake_case) → TaxIntelligenceProfile property key (camelCase)
const MODULE_TO_PROFILE_KEY: Record<string, string> = {
  personal: 'personal',
  filing: 'filing',
  household: 'household',
  income: 'income',
  business: 'business',
  assets: 'assets',
  investments: 'investments',
  rentals: 'rentals',
  state_residency: 'stateResidency',
  deductions: 'deductions',
  special_situations: 'specialSituations',
};

export const GET = withApiSecurity(
  {
    requireAuth: true,
  },
  async (req, { supabase, params }) => {
    const rawModule = params?.module;
    const moduleName = URL_TO_MODULE_MAP[rawModule];
    if (!moduleName) {
      return NextResponse.json({ error: `Invalid module name: ${rawModule}` }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const taxYear = parseInt(searchParams.get('taxYear') || '2026', 10);

    const fullProfile = await loadFullProfile(supabase, req.user.id, taxYear);
    const profileKey = MODULE_TO_PROFILE_KEY[moduleName] || moduleName;
    const moduleData = fullProfile[profileKey as keyof typeof fullProfile];

    return NextResponse.json({ module: moduleName, data: moduleData });
  }
);

export const PUT = withApiSecurity(
  {
    requireAuth: true,
  },
  async (req, { supabase, params }) => {
    const rawModule = params?.module;
    const moduleName = URL_TO_MODULE_MAP[rawModule];
    if (!moduleName) {
      return NextResponse.json({ error: `Invalid module name: ${rawModule}` }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const { searchParams } = new URL(req.url);
    const taxYear = parseInt(body.taxYear || searchParams.get('taxYear') || '2026', 10);
    const isDraft = body.isDraft !== false;

    // Use data wrapper if present, otherwise treat the whole body (except metadata like taxYear/isDraft) as payload
    const payload = body.data !== undefined ? body.data : { ...body };
    delete payload.taxYear;
    delete payload.isDraft;

    try {
      const result = await saveModule(
        supabase,
        req.user.id,
        taxYear,
        moduleName,
        payload,
        isDraft
      );
      return NextResponse.json(result);
    } catch (err: unknown) {
      console.error(`Error saving module ${moduleName}:`, err);
      const errorWithDetails = err as { message?: string; errors?: unknown; flatten?: () => unknown };
      return NextResponse.json(
        {
          error: errorWithDetails?.message || 'Failed to save module data',
          details: errorWithDetails?.errors || (typeof errorWithDetails?.flatten === 'function' ? errorWithDetails.flatten() : undefined),
        },
        { status: 400 }
      );
    }
  }
);

export const PATCH = PUT;
