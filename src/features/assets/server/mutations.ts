'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/services/supabase/server';
import { loadFullProfile, saveModule } from '@/services/profile/profile.service';
import { resolveDashboardTaxYear, type DashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';
import type { AssetRecord, InvestmentAccount } from '@/types/profile.types';

const ASSET_TYPES = new Set<AssetRecord['assetType']>([
  'primary_home', 'second_home', 'rental_property', 'vehicle', 'equipment', 'land', 'other',
]);
const DEPRECIATION_METHODS = new Set<NonNullable<AssetRecord['depreciationMethod']>>([
  'straight_line', 'macrs', 'section_179', 'bonus', 'none',
]);
const INVESTMENT_TYPES = new Set<InvestmentAccount['accountType']>([
  'brokerage', 'crypto_wallet', 'crypto_exchange', 'mutual_fund', 'bond', 'options',
  'traditional_ira', 'roth_ira', 'sep_ira', 'solo_401k', 'employer_401k', 'simple_ira',
  '403b', '457b', 'hsa', 'esa', 'other',
]);
const CONTRIBUTION_TYPES = new Set<NonNullable<InvestmentAccount['contributionType']>>([
  'employee', 'employer', 'owner', 'rollover', 'other',
]);

function getString(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function requiredString(formData: FormData, name: string, label: string) {
  const value = getString(formData, name);
  if (!value) throw new Error(`${label} is required`);
  return value;
}

function optionalMoney(formData: FormData, name: string) {
  const value = getString(formData, name);
  if (!value) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error(`${name.replace(/_/g, ' ')} must be a non-negative amount`);
  return Math.round(amount * 100);
}

function moneyOrZero(formData: FormData, name: string) {
  return optionalMoney(formData, name) ?? 0;
}

function optionalInteger(formData: FormData, name: string) {
  const value = getString(formData, name);
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${name.replace(/_/g, ' ')} must be a non-negative whole number`);
  return parsed;
}

function optionalPercent(formData: FormData, name: string) {
  const value = getString(formData, name);
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) throw new Error(`${name.replace(/_/g, ' ')} must be between 0 and 100`);
  return parsed;
}

function optionalDate(formData: FormData, name: string) {
  const value = getString(formData, name);
  return value || null;
}

function optionalStateCode(formData: FormData) {
  const value = getString(formData, 'state_code').toUpperCase();
  return value || null;
}

function parseChoice<T extends string>(value: string, values: Set<T>, label: string): T {
  if (!values.has(value as T)) throw new Error(`Select a valid ${label}`);
  return value as T;
}

function assetFromForm(formData: FormData, existing?: AssetRecord, sortOrder = existing?.sortOrder ?? 0) {
  const isDepreciable = formData.get('is_depreciable') === 'on';
  const depreciationMethod = getString(formData, 'depreciation_method');

  return {
    ...(existing ?? {}),
    assetType: parseChoice(getString(formData, 'asset_type'), ASSET_TYPES, 'asset type'),
    description: requiredString(formData, 'description', 'Description'),
    acquisitionDate: optionalDate(formData, 'acquisition_date'),
    acquisitionCostCents: optionalMoney(formData, 'acquisition_cost'),
    currentValueCents: optionalMoney(formData, 'current_value'),
    addressLine1: getString(formData, 'address_line1') || null,
    addressLine2: getString(formData, 'address_line2') || null,
    city: getString(formData, 'city') || null,
    stateCode: optionalStateCode(formData),
    zipCode: getString(formData, 'zip_code') || null,
    vehicleYear: optionalInteger(formData, 'vehicle_year'),
    vehicleMake: getString(formData, 'vehicle_make') || null,
    vehicleModel: getString(formData, 'vehicle_model') || null,
    businessUsePercentage: optionalPercent(formData, 'business_use_percentage'),
    totalMilesDriven: optionalInteger(formData, 'total_miles_driven'),
    businessMilesDriven: optionalInteger(formData, 'business_miles_driven'),
    isDepreciable,
    depreciationMethod: isDepreciable && depreciationMethod
      ? parseChoice(depreciationMethod, DEPRECIATION_METHODS, 'depreciation method')
      : null,
    usefulLifeYears: optionalInteger(formData, 'useful_life_years'),
    accumulatedDepreciationCents: optionalMoney(formData, 'accumulated_depreciation'),
    sortOrder,
    metadata: existing?.metadata ?? { source: 'assets_workspace' },
  };
}

function investmentFromForm(formData: FormData, existing?: InvestmentAccount, sortOrder = existing?.sortOrder ?? 0) {
  const contributionType = getString(formData, 'contribution_type');
  const last4 = getString(formData, 'account_last4');
  if (last4 && !/^\d{4}$/.test(last4)) throw new Error('Account last 4 must be four digits');

  return {
    ...(existing ?? {}),
    accountType: parseChoice(getString(formData, 'account_type'), INVESTMENT_TYPES, 'account type'),
    institutionName: getString(formData, 'institution_name') || null,
    accountNickname: getString(formData, 'account_nickname') || null,
    accountLast4: last4 || null,
    balanceCents: optionalMoney(formData, 'balance'),
    costBasisCents: optionalMoney(formData, 'cost_basis'),
    annualContributionCents: moneyOrZero(formData, 'annual_contribution'),
    employerMatchCents: moneyOrZero(formData, 'employer_match'),
    catchUpContributionCents: moneyOrZero(formData, 'catch_up_contribution'),
    contributionType: contributionType ? parseChoice(contributionType, CONTRIBUTION_TYPES, 'contribution type') : null,
    distributionAmountCents: moneyOrZero(formData, 'distribution_amount'),
    isEarlyDistribution: formData.get('is_early_distribution') === 'on',
    isRothConversion: formData.get('is_roth_conversion') === 'on',
    realizedGainsCents: moneyOrZero(formData, 'realized_gains'),
    realizedLossesCents: moneyOrZero(formData, 'realized_losses'),
    hasWashSales: formData.get('has_wash_sales') === 'on',
    currency: 'USD',
    sortOrder,
    metadata: existing?.metadata ?? { source: 'assets_workspace' },
  };
}

function getTaxYearFromForm(formData: FormData): DashboardTaxYear {
  const value = getString(formData, 'tax_year');
  const selection = resolveDashboardTaxYear(value);
  if (!value || selection.status !== 'selected' || selection.source !== 'query') {
    throw new Error('Select a supported tax year before saving this record');
  }
  return selection.taxYear;
}

async function getWritableProfile(taxYear: DashboardTaxYear) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');
  return { supabase, user, profile: await loadFullProfile(supabase, user.id, taxYear) };
}

function revalidateAssetPaths() {
  revalidatePath('/assets');
  revalidatePath('/dashboard');
  revalidatePath('/settings/profile');
}

export async function addAsset(formData: FormData) {
  const taxYear = getTaxYearFromForm(formData);
  const { supabase, user, profile } = await getWritableProfile(taxYear);
  const assets = [...profile.assets.assets, assetFromForm(formData, undefined, profile.assets.assets.length)];
  await saveModule(supabase, user.id, taxYear, 'assets', { assets });
  revalidateAssetPaths();
}

export async function updateAsset(formData: FormData) {
  const id = requiredString(formData, 'id', 'Asset id');
  const taxYear = getTaxYearFromForm(formData);
  const { supabase, user, profile } = await getWritableProfile(taxYear);
  let found = false;
  const assets = profile.assets.assets.map((asset) => {
    if (asset.id !== id) return asset;
    found = true;
    return assetFromForm(formData, asset);
  });
  if (!found) throw new Error('Asset was not found');
  await saveModule(supabase, user.id, taxYear, 'assets', { assets });
  revalidateAssetPaths();
}

export async function deleteAsset(formData: FormData) {
  const id = requiredString(formData, 'id', 'Asset id');
  const taxYear = getTaxYearFromForm(formData);
  const { supabase, user, profile } = await getWritableProfile(taxYear);
  const assets = profile.assets.assets.filter((asset) => asset.id !== id);
  if (assets.length === profile.assets.assets.length) throw new Error('Asset was not found');
  await saveModule(supabase, user.id, taxYear, 'assets', { assets });
  revalidateAssetPaths();
}

export async function addInvestmentAccount(formData: FormData) {
  const taxYear = getTaxYearFromForm(formData);
  const { supabase, user, profile } = await getWritableProfile(taxYear);
  const accounts = [...profile.investments.accounts, investmentFromForm(formData, undefined, profile.investments.accounts.length)];
  await saveModule(supabase, user.id, taxYear, 'investments', { accounts });
  revalidateAssetPaths();
}

export async function updateInvestmentAccount(formData: FormData) {
  const id = requiredString(formData, 'id', 'Investment account id');
  const taxYear = getTaxYearFromForm(formData);
  const { supabase, user, profile } = await getWritableProfile(taxYear);
  let found = false;
  const accounts = profile.investments.accounts.map((account) => {
    if (account.id !== id) return account;
    found = true;
    return investmentFromForm(formData, account);
  });
  if (!found) throw new Error('Investment account was not found');
  await saveModule(supabase, user.id, taxYear, 'investments', { accounts });
  revalidateAssetPaths();
}

export async function deleteInvestmentAccount(formData: FormData) {
  const id = requiredString(formData, 'id', 'Investment account id');
  const taxYear = getTaxYearFromForm(formData);
  const { supabase, user, profile } = await getWritableProfile(taxYear);
  const accounts = profile.investments.accounts.filter((account) => account.id !== id);
  if (accounts.length === profile.investments.accounts.length) throw new Error('Investment account was not found');
  await saveModule(supabase, user.id, taxYear, 'investments', { accounts });
  revalidateAssetPaths();
}
