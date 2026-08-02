'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/services/supabase/server';
import { loadFullProfile, saveModule } from '@/services/profile/profile.service';
import type { IncomeSource, IncomeType } from '@/types/profile.types';

const INCOME_TYPES = new Set<IncomeType>([
  'w2',
  '1099_nec',
  '1099_k',
  '1099_misc',
  'self_employment',
  'rental',
  'royalties',
  'dividends_ordinary',
  'dividends_qualified',
  'interest',
  'crypto',
  'stock_gains',
  'stock_losses',
  'foreign_income',
  'unemployment',
  'retirement_distribution',
  'social_security',
  'alimony',
  'gambling',
  'partnership_k1',
  's_corp_k1',
  'trust_k1',
  'other',
]);

function getString(formData: FormData, field: string) {
  const value = formData.get(field);
  return typeof value === 'string' ? value.trim() : '';
}

function parseMoneyCents(formData: FormData, field: string, fallback = 0) {
  const value = getString(formData, field);
  if (!value) return fallback;

  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`${field.replace(/_/g, ' ')} must be a non-negative amount`);
  }

  return Math.round(amount * 100);
}

function parseIncomeType(formData: FormData): IncomeType {
  const value = getString(formData, 'income_type');
  if (!INCOME_TYPES.has(value as IncomeType)) {
    throw new Error('Select a valid income classification');
  }
  return value as IncomeType;
}

function parseStateCode(formData: FormData) {
  const value = getString(formData, 'state_code').toUpperCase();
  return value || null;
}

function parseOptionalMoneyCents(formData: FormData, field: string): number | null {
  const value = getString(formData, field);
  if (!value) return null;

  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`${field.replace(/_/g, ' ')} must be a non-negative amount`);
  }

  return Math.round(amount * 100);
}

function setOrDeleteMetadata(metadata: Record<string, unknown>, key: string, value: unknown) {
  if (value === null || value === undefined || value === '') {
    delete metadata[key];
    return;
  }
  metadata[key] = value;
}

function fromForm(formData: FormData, existing?: IncomeSource) {
  const description = getString(formData, 'description');
  const payerName = getString(formData, 'payer_name');
  const isRecurring = formData.get('is_recurring') === 'on';
  const incomeType = parseIncomeType(formData);
  const metadata: Record<string, unknown> = {
    ...(existing?.metadata ?? { source: 'income_workspace' }),
  };

  if (incomeType === '1099_k') {
    metadata.isBusinessActivity = formData.get('is_business_activity') === 'on';
  } else {
    delete metadata.isBusinessActivity;
  }

  if (incomeType === '1099_misc' || incomeType === 'other') {
    setOrDeleteMetadata(metadata, 'taxTreatment', getString(formData, 'tax_treatment'));
  } else {
    delete metadata.taxTreatment;
  }

  if (incomeType === 'stock_gains' || incomeType === 'stock_losses' || incomeType === 'crypto') {
    setOrDeleteMetadata(metadata, 'holdingPeriod', getString(formData, 'holding_period'));
    setOrDeleteMetadata(metadata, 'proceedsCents', parseOptionalMoneyCents(formData, 'proceeds'));
    setOrDeleteMetadata(metadata, 'costBasisCents', parseOptionalMoneyCents(formData, 'cost_basis'));
  } else {
    delete metadata.holdingPeriod;
    delete metadata.proceedsCents;
    delete metadata.costBasisCents;
  }

  return {
    ...(existing ?? {}),
    businessProfileId: existing?.businessProfileId ?? null,
    incomeType,
    payerName: payerName || null,
    amountCents: parseMoneyCents(formData, 'amount'),
    federalTaxWithheldCents: parseMoneyCents(formData, 'federal_withheld'),
    stateTaxWithheldCents: parseMoneyCents(formData, 'state_withheld'),
    currency: 'USD',
    stateCode: parseStateCode(formData),
    locality: existing?.locality ?? null,
    isRecurring,
    recurringFrequency: isRecurring ? (getString(formData, 'recurring_frequency') || 'monthly') as IncomeSource['recurringFrequency'] : null,
    taxYearEarned: 2026,
    description: description || null,
    dataSource: 'user_entered',
    confidenceScore: 1,
    sortOrder: existing?.sortOrder ?? 0,
    metadata,
  };
}

async function getWritableProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const profile = await loadFullProfile(supabase, user.id, 2026);
  return { supabase, user, profile };
}

function revalidateIncomePaths() {
  revalidatePath('/income');
  revalidatePath('/dashboard');
  revalidatePath('/settings/profile');
}

export async function addIncomeEntry(formData: FormData) {
  const { supabase, user, profile } = await getWritableProfile();
  const entry = fromForm(formData);

  await saveModule(
    supabase,
    user.id,
    2026,
    'income',
    { sources: [...profile.income.sources, { ...entry, sortOrder: profile.income.sources.length }] },
  );
  revalidateIncomePaths();
}

export async function updateIncomeEntry(formData: FormData) {
  const id = getString(formData, 'id');
  if (!id) throw new Error('Income source id is required');

  const { supabase, user, profile } = await getWritableProfile();
  let found = false;
  const sources = profile.income.sources.map((entry) => {
    if (entry.id !== id) return entry;
    found = true;
    return fromForm(formData, entry);
  });

  if (!found) throw new Error('Income source was not found');

  await saveModule(supabase, user.id, 2026, 'income', { sources });
  revalidateIncomePaths();
}

export async function deleteIncomeEntry(id: string) {
  if (!id) throw new Error('Income source id is required');

  const { supabase, user, profile } = await getWritableProfile();
  const sources = profile.income.sources.filter((entry) => entry.id !== id);
  if (sources.length === profile.income.sources.length) {
    throw new Error('Income source was not found');
  }

  await saveModule(supabase, user.id, 2026, 'income', { sources });
  revalidateIncomePaths();
}
