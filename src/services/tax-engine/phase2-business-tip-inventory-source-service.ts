import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';

type Client = SupabaseClient<Database>;
type Row = Record<string, unknown>;

export interface CurrentPhase2ScheduleCBusiness {
  readonly id: string;
  readonly businessName: string;
  readonly recipient: 'primary' | 'spouse';
  readonly updatedAt: string;
}

export interface CurrentPhase2BusinessProfileSource {
  readonly id: string;
  readonly businessName: string;
  readonly businessActivity: string | null;
  readonly occupation: string | null;
  readonly isFarmer: boolean;
  readonly isFisherman: boolean;
  readonly isAirbnbHost: boolean;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly updatedAt: string;
}

export interface CurrentPhase2RentalPropertySource {
  readonly id: string;
  readonly description: string;
  readonly propertyType: string;
  readonly isActive: boolean;
  readonly updatedAt: string;
}

export interface CurrentPhase2InformationReturnSource {
  readonly id: string;
  readonly formType: '1099_nec' | '1099_k' | '1099_misc';
  readonly payerName: string;
  readonly recipient: 'primary' | 'spouse';
  readonly reportingStatus: 'original' | 'corrected_replacement' | 'duplicate_disputed';
  readonly updatedAt: string;
}

export interface CurrentPhase2BusinessTipInventorySources {
  readonly scheduleCBusinesses: readonly CurrentPhase2ScheduleCBusiness[];
  readonly businessProfiles: readonly CurrentPhase2BusinessProfileSource[];
  readonly rentalProperties: readonly CurrentPhase2RentalPropertySource[];
  readonly informationReturns: readonly CurrentPhase2InformationReturnSource[];
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function displayBusinessName(row: Row): string {
  return optionalText(row.business_name)
    ?? optionalText(row.business_activity)
    ?? optionalText(row.occupation)
    ?? 'Unnamed business profile';
}

function displayRental(row: Row): string {
  const address = [row.address_line1, row.address_line2, row.city, row.state_code]
    .map(optionalText)
    .filter((value): value is string => value !== null)
    .join(', ');
  const type = optionalText(row.property_type)?.replaceAll('_', ' ') ?? 'rental property';
  return address ? `${type} · ${address}` : type;
}

/**
 * Loads every exact-profile persisted source row that the owner must explicitly
 * reconcile. business_profiles, rental_properties, and Form 1099 rows are
 * profile-scoped; the tax profile itself is tax-year-specific. Their ids are
 * not inferred matches to activities and are never silently merged.
 */
export async function loadCurrentPhase2BusinessTipInventorySources(
  client: Client,
  profileId: string,
  taxYear: 2024 | 2025 | 2026,
): Promise<CurrentPhase2BusinessTipInventorySources> {
  const [businessRows, intakeEvents, profileBusinessRows, rentalRows, formRows] = await Promise.all([
    readPersistedRows(client, 'tax_businesses', 'id,tax_profile_id,tax_year,business_name,recipient,updated_at', [
      { column: 'tax_profile_id', operator: 'eq', value: profileId },
      { column: 'tax_year', operator: 'eq', value: taxYear },
    ]),
    readPersistedRows(client, 'tax_phase3_fact_intake_events', 'supersedes_source_record_table,supersedes_source_record_id', [
      { column: 'tax_profile_id', operator: 'eq', value: profileId },
      { column: 'tax_year', operator: 'eq', value: taxYear },
    ]),
    readPersistedRows(client, 'business_profiles', 'id,tax_profile_id,business_name,business_activity,occupation,is_farmer,is_fisherman,is_airbnb_host,start_date,end_date,updated_at', [
      { column: 'tax_profile_id', operator: 'eq', value: profileId },
    ]),
    readPersistedRows(client, 'rental_properties', 'id,tax_profile_id,property_type,address_line1,address_line2,city,state_code,is_active,updated_at', [
      { column: 'tax_profile_id', operator: 'eq', value: profileId },
    ]),
    readPersistedRows(client, 'tax_1099_forms', 'id,tax_profile_id,form_type,payer_name,recipient,reporting_status,updated_at', [
      { column: 'tax_profile_id', operator: 'eq', value: profileId },
    ]),
  ]);
  const supersededBusinessIds = new Set(intakeEvents.flatMap((event) =>
    event.supersedes_source_record_table === 'tax_businesses' && typeof event.supersedes_source_record_id === 'string'
      ? [event.supersedes_source_record_id]
      : [],
  ));
  const supersededFormIds = new Set(intakeEvents.flatMap((event) =>
    event.supersedes_source_record_table === 'tax_1099_forms' && typeof event.supersedes_source_record_id === 'string'
      ? [event.supersedes_source_record_id]
      : [],
  ));
  if ([...businessRows, ...profileBusinessRows, ...rentalRows, ...formRows].some((row) => typeof row.updated_at !== 'string')) {
    throw new Error('Persisted business, rental, and information-return source rows must include their last-update timestamp for inventory review.');
  }
  if (businessRows.some((row) => !supersededBusinessIds.has(String(row.id))
    && (typeof row.business_name !== 'string' || (row.recipient !== 'primary' && row.recipient !== 'spouse')))) {
    throw new Error('Current persisted Schedule C rows must include a saved name and taxpayer recipient for inventory review.');
  }
  if (formRows.some((row) => !supersededFormIds.has(String(row.id))
    && (typeof row.id !== 'string'
      || (row.form_type !== '1099_nec' && row.form_type !== '1099_k' && row.form_type !== '1099_misc')
      || typeof row.payer_name !== 'string' || !row.payer_name.trim()
      || (row.recipient !== 'primary' && row.recipient !== 'spouse')
      || (row.reporting_status !== 'original' && row.reporting_status !== 'corrected_replacement' && row.reporting_status !== 'duplicate_disputed')))) {
    throw new Error('Current persisted Forms 1099 must include a saved payer, supported form type, reporting status, and taxpayer recipient for inventory review.');
  }
  const scheduleCBusinesses = businessRows
    .filter((row) => typeof row.id === 'string' && !supersededBusinessIds.has(row.id)
      && typeof row.business_name === 'string' && (row.recipient === 'primary' || row.recipient === 'spouse'))
    .map((row) => ({ id: row.id as string, businessName: row.business_name as string, recipient: row.recipient as 'primary' | 'spouse', updatedAt: row.updated_at as string }));
  const businessProfiles = profileBusinessRows
    .filter((row) => typeof row.id === 'string')
    .map((row) => ({
      id: row.id as string,
      businessName: displayBusinessName(row),
      businessActivity: optionalText(row.business_activity),
      occupation: optionalText(row.occupation),
      isFarmer: row.is_farmer === true,
      isFisherman: row.is_fisherman === true,
      isAirbnbHost: row.is_airbnb_host === true,
      startDate: optionalText(row.start_date),
      endDate: optionalText(row.end_date),
      updatedAt: row.updated_at as string,
    }));
  const rentalProperties = rentalRows
    .filter((row) => typeof row.id === 'string')
    .map((row) => ({
      id: row.id as string,
      description: displayRental(row),
      propertyType: optionalText(row.property_type) ?? 'other',
      isActive: row.is_active === true,
      updatedAt: row.updated_at as string,
    }));

  const informationReturns = formRows
    .filter((row) => typeof row.id === 'string' && !supersededFormIds.has(row.id)
      && (row.form_type === '1099_nec' || row.form_type === '1099_k' || row.form_type === '1099_misc')
      && typeof row.payer_name === 'string'
      && (row.recipient === 'primary' || row.recipient === 'spouse')
      && (row.reporting_status === 'original' || row.reporting_status === 'corrected_replacement' || row.reporting_status === 'duplicate_disputed'))
    .map((row) => ({
      id: row.id as string,
      formType: row.form_type as CurrentPhase2InformationReturnSource['formType'],
      payerName: (row.payer_name as string).trim(),
      recipient: row.recipient as 'primary' | 'spouse',
      reportingStatus: row.reporting_status as CurrentPhase2InformationReturnSource['reportingStatus'],
      updatedAt: row.updated_at as string,
    }));

  return { scheduleCBusinesses, businessProfiles, rentalProperties, informationReturns };
}
