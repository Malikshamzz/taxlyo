import { createHash } from 'node:crypto';

export type Phase2Schedule1ABusinessTipInventoryYear = 2024 | 2025 | 2026;
export type Phase2Schedule1ABusinessActivityKind =
  | 'schedule_c'
  | 'schedule_e_rental'
  | 'schedule_e_royalty'
  | 'schedule_e_other'
  | 'schedule_f'
  | 'other_business_activity';
export type Phase2Schedule1ABusinessTipInventoryRecipient = 'primary' | 'spouse' | 'unresolved';
export type Phase2Schedule1ABusinessTipInventorySourceTable = 'business_profiles' | 'rental_properties' | 'tax_1099_forms';

interface ActivityBase {
  readonly kind: Phase2Schedule1ABusinessActivityKind;
  readonly businessRecordId: string | null;
  readonly activityName: string;
  readonly recipient: Phase2Schedule1ABusinessTipInventoryRecipient;
  /** Null means the taxpayer has not resolved the reported tip amount. */
  readonly reportedTipIncomeCents: number | null;
}

export type Phase2Schedule1ABusinessTipInventoryActivityV1 = ActivityBase;

export interface Phase2Schedule1ABusinessTipInventoryActivityV2 extends ActivityBase {
  readonly activityId: string;
  readonly businessRecordUpdatedAt: string | null;
}

export interface Phase2Schedule1ABusinessTipInventorySourceDisposition {
  readonly sourceTable: Phase2Schedule1ABusinessTipInventorySourceTable;
  readonly sourceRecordId: string;
  readonly sourceUpdatedAt: string;
  readonly disposition: 'represented' | 'not_applicable';
  readonly activityId: string | null;
  /** Required when a saved profile record is explicitly not applicable for this year. */
  readonly reason: string | null;
}

export interface Phase2Schedule1ABusinessTipInventoryPayloadV1 {
  readonly schemaVersion: 'business-tip-inventory-v1';
  readonly activities: readonly Phase2Schedule1ABusinessTipInventoryActivityV1[];
}

export interface Phase2Schedule1ABusinessTipInventoryPayloadV2 {
  readonly schemaVersion: 'business-tip-inventory-v2';
  readonly activities: readonly Phase2Schedule1ABusinessTipInventoryActivityV2[];
  readonly sourceRecordCrosswalk: readonly Phase2Schedule1ABusinessTipInventorySourceDisposition[];
}

export interface Phase2Schedule1ABusinessTipInventoryPayloadV3 {
  readonly schemaVersion: 'business-tip-inventory-v3';
  readonly activities: readonly Phase2Schedule1ABusinessTipInventoryActivityV2[];
  readonly sourceRecordCrosswalk: readonly Phase2Schedule1ABusinessTipInventorySourceDisposition[];
}

export type Phase2Schedule1ABusinessTipInventoryPayload =
  | Phase2Schedule1ABusinessTipInventoryPayloadV1
  | Phase2Schedule1ABusinessTipInventoryPayloadV2
  | Phase2Schedule1ABusinessTipInventoryPayloadV3;

export interface Phase2Schedule1ABusinessTipInventoryCurrentProfileSources {
  readonly businessProfiles: readonly { readonly id: string; readonly updatedAt: string }[];
  readonly rentalProperties: readonly { readonly id: string; readonly updatedAt: string }[];
  readonly informationReturns: readonly { readonly id: string; readonly updatedAt: string }[];
}

export interface Phase2Schedule1ABusinessTipInventoryCurrentScheduleCBusiness {
  readonly id: string;
  readonly businessName: string;
  readonly recipient: 'primary' | 'spouse';
  readonly updatedAt: string;
}

const activityKinds: readonly Phase2Schedule1ABusinessActivityKind[] = [
  'schedule_c', 'schedule_e_rental', 'schedule_e_royalty', 'schedule_e_other', 'schedule_f', 'other_business_activity',
];
const recipients: readonly Phase2Schedule1ABusinessTipInventoryRecipient[] = ['primary', 'spouse', 'unresolved'];
const sourceTables: readonly Phase2Schedule1ABusinessTipInventorySourceTable[] = ['business_profiles', 'rental_properties', 'tax_1099_forms'];

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function compareJson(left: unknown, right: unknown): number {
  const leftKey = JSON.stringify(left);
  const rightKey = JSON.stringify(right);
  return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
}

export function normalizePhase2Schedule1ABusinessTipInventory(
  input: unknown,
): Phase2Schedule1ABusinessTipInventoryPayload | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  const version = value.schemaVersion;
  const isV1 = version === 'business-tip-inventory-v1';
  const isV2 = version === 'business-tip-inventory-v2';
  const isV3 = version === 'business-tip-inventory-v3';
  if ((!isV1 && !isV2 && !isV3) || !Array.isArray(value.activities) || value.activities.length > 100
    || !hasExactKeys(value, isV1 ? ['schemaVersion', 'activities'] : ['schemaVersion', 'activities', 'sourceRecordCrosswalk'])) return null;

  const activityIds = new Set<string>();
  const scheduleCBusinessIds = new Set<string>();
  const activities: (Phase2Schedule1ABusinessTipInventoryActivityV1 | Phase2Schedule1ABusinessTipInventoryActivityV2)[] = [];
  for (const raw of value.activities) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const activity = raw as Record<string, unknown>;
    const activityKeys = isV1
      ? ['kind', 'businessRecordId', 'activityName', 'recipient', 'reportedTipIncomeCents']
      : ['activityId', 'kind', 'businessRecordId', 'businessRecordUpdatedAt', 'activityName', 'recipient', 'reportedTipIncomeCents'];
    if (!hasExactKeys(activity, activityKeys)
      || typeof activity.kind !== 'string' || !(activityKinds as readonly string[]).includes(activity.kind)
      || typeof activity.activityName !== 'string' || !activity.activityName.trim()
      || activity.activityName.trim().length > 255
      || typeof activity.recipient !== 'string' || !(recipients as readonly string[]).includes(activity.recipient)) return null;

    if (!isV1) {
      if (!isUuid(activity.activityId) || activityIds.has(activity.activityId.toLowerCase())) return null;
      activityIds.add(activity.activityId.toLowerCase());
    }

    const businessRecordId = activity.businessRecordId === null
      ? null
      : isUuid(activity.businessRecordId) ? activity.businessRecordId.toLowerCase() : activity.businessRecordId;
    if (businessRecordId !== null && !isUuid(businessRecordId)) return null;
    if ((activity.kind === 'schedule_c') !== (businessRecordId !== null)) return null;
    if (!isV1 && activity.kind === 'schedule_c'
      && (typeof activity.businessRecordUpdatedAt !== 'string' || Number.isNaN(Date.parse(activity.businessRecordUpdatedAt)))) return null;
    if (!isV1 && activity.kind !== 'schedule_c' && activity.businessRecordUpdatedAt !== null) return null;

    const reportedTipIncomeCents = activity.reportedTipIncomeCents;
    if (reportedTipIncomeCents !== null
      && (typeof reportedTipIncomeCents !== 'number' || !Number.isSafeInteger(reportedTipIncomeCents) || reportedTipIncomeCents < 0)) return null;

    const normalized = {
      ...(!isV1 ? { activityId: (activity.activityId as string).toLowerCase() } : {}),
      ...(!isV1 ? { businessRecordUpdatedAt: activity.businessRecordUpdatedAt as string | null } : {}),
      kind: activity.kind as Phase2Schedule1ABusinessActivityKind,
      businessRecordId,
      activityName: activity.activityName.trim(),
      recipient: activity.recipient as Phase2Schedule1ABusinessTipInventoryRecipient,
      reportedTipIncomeCents,
    };
    activities.push(normalized);
    if (normalized.kind === 'schedule_c') {
      if (scheduleCBusinessIds.has(normalized.businessRecordId!)) return null;
      scheduleCBusinessIds.add(normalized.businessRecordId!);
    }
  }

  activities.sort(compareJson);
  if (isV1) return { schemaVersion: 'business-tip-inventory-v1', activities: activities as Phase2Schedule1ABusinessTipInventoryActivityV1[] };

  if (!Array.isArray(value.sourceRecordCrosswalk) || value.sourceRecordCrosswalk.length > 500) return null;
  const crosswalkKeys = new Set<string>();
  const crosswalk: Phase2Schedule1ABusinessTipInventorySourceDisposition[] = [];
  for (const raw of value.sourceRecordCrosswalk) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const record = raw as Record<string, unknown>;
    if (!hasExactKeys(record, ['sourceTable', 'sourceRecordId', 'sourceUpdatedAt', 'disposition', 'activityId', 'reason'])
      || typeof record.sourceTable !== 'string' || !(sourceTables as readonly string[]).includes(record.sourceTable)
      || (isV2 && record.sourceTable === 'tax_1099_forms')
      || !isUuid(record.sourceRecordId)
      || typeof record.sourceUpdatedAt !== 'string' || Number.isNaN(Date.parse(record.sourceUpdatedAt))) return null;
    const sourceRecordId = record.sourceRecordId.toLowerCase();
    const identity = `${record.sourceTable}:${sourceRecordId}`;
    if (crosswalkKeys.has(identity)) return null;
    crosswalkKeys.add(identity);

    if (record.disposition === 'represented') {
      if (!isUuid(record.activityId) || !activityIds.has(record.activityId.toLowerCase()) || record.reason !== null) return null;
      crosswalk.push({
        sourceTable: record.sourceTable as Phase2Schedule1ABusinessTipInventorySourceTable,
        sourceRecordId,
        sourceUpdatedAt: record.sourceUpdatedAt,
        disposition: 'represented',
        activityId: record.activityId.toLowerCase(),
        reason: null,
      });
    } else if (record.disposition === 'not_applicable') {
      if (record.activityId !== null || typeof record.reason !== 'string' || !record.reason.trim() || record.reason.trim().length > 500) return null;
      crosswalk.push({
        sourceTable: record.sourceTable as Phase2Schedule1ABusinessTipInventorySourceTable,
        sourceRecordId,
        sourceUpdatedAt: record.sourceUpdatedAt,
        disposition: 'not_applicable',
        activityId: null,
        reason: record.reason.trim(),
      });
    } else return null;
  }

  crosswalk.sort(compareJson);
  return {
    schemaVersion: isV3 ? 'business-tip-inventory-v3' : 'business-tip-inventory-v2',
    activities: activities as Phase2Schedule1ABusinessTipInventoryActivityV2[],
    sourceRecordCrosswalk: crosswalk,
  };
}

/** Returns true only when a v3 attestation covers every current profile-backed and information-return row exactly once. */
export function phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(
  inventory: Phase2Schedule1ABusinessTipInventoryPayload | null,
  sources: Phase2Schedule1ABusinessTipInventoryCurrentProfileSources,
): boolean {
  if (!inventory || inventory.schemaVersion !== 'business-tip-inventory-v3') return false;
  const expected = new Set([
    ...sources.businessProfiles.map((source) => `business_profiles:${source.id}`),
    ...sources.rentalProperties.map((source) => `rental_properties:${source.id}`),
    ...sources.informationReturns.map((source) => `tax_1099_forms:${source.id}`),
  ]);
  const actual = new Set(inventory.sourceRecordCrosswalk.map((record) => `${record.sourceTable}:${record.sourceRecordId}`));
  if (expected.size !== actual.size || [...expected].some((identity) => !actual.has(identity))) return false;
  const updatedAtByIdentity = new Map([
    ...sources.businessProfiles.map((source) => [`business_profiles:${source.id}`, source.updatedAt] as const),
    ...sources.rentalProperties.map((source) => [`rental_properties:${source.id}`, source.updatedAt] as const),
    ...sources.informationReturns.map((source) => [`tax_1099_forms:${source.id}`, source.updatedAt] as const),
  ]);
  return inventory.sourceRecordCrosswalk.every((record) =>
    updatedAtByIdentity.get(`${record.sourceTable}:${record.sourceRecordId}`) === record.sourceUpdatedAt,
  );
}

/** 2024 uses this record for activity coverage only; section 224 tips do not apply. */
export function phase2Schedule1ABusinessTipInventoryMatchesTaxYear(
  inventory: Phase2Schedule1ABusinessTipInventoryPayload | null,
  taxYear: number,
): boolean {
  if (!inventory || inventory.schemaVersion !== 'business-tip-inventory-v3'
    || (taxYear !== 2024 && taxYear !== 2025 && taxYear !== 2026)) return false;
  return taxYear !== 2024 || inventory.activities.every((activity) => activity.reportedTipIncomeCents === null);
}

/** Confirms the saved Schedule C activity identities and row revisions are current. */
export function phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(
  inventory: Phase2Schedule1ABusinessTipInventoryPayload | null,
  businesses: readonly Phase2Schedule1ABusinessTipInventoryCurrentScheduleCBusiness[],
): boolean {
  if (!inventory || (inventory.schemaVersion !== 'business-tip-inventory-v2' && inventory.schemaVersion !== 'business-tip-inventory-v3')) return false;
  const activities = inventory.activities.filter((activity) => activity.kind === 'schedule_c');
  return activities.length === businesses.length && businesses.every((business) => activities.some((activity) =>
    activity.kind === 'schedule_c'
      && activity.businessRecordId === business.id
      && activity.activityName === business.businessName
      && activity.recipient === business.recipient
      && activity.businessRecordUpdatedAt === business.updatedAt,
  ));
}

/**
 * Binds an exact-year owner attestation to its source-document bytes. A match
 * confirms transcription of the submitted inventory only; it cannot prove
 * that the taxpayer omitted no activity or source.
 */
export function phase2Schedule1ABusinessTipInventoryDigest(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly sourceDocumentSha256: string;
  readonly inventory: unknown;
}): string | null {
  if (!input.taxProfileId.trim() || (input.taxYear !== 2024 && input.taxYear !== 2025 && input.taxYear !== 2026)
    || !/^[0-9a-f]{64}$/.test(input.sourceDocumentSha256)) return null;
  const inventory = normalizePhase2Schedule1ABusinessTipInventory(input.inventory);
  if (!inventory || input.taxYear === 2024 && !phase2Schedule1ABusinessTipInventoryMatchesTaxYear(inventory, input.taxYear)) return null;
  const digestVersion = inventory.schemaVersion === 'business-tip-inventory-v1' ? 'v1'
    : inventory.schemaVersion === 'business-tip-inventory-v2' ? 'v2' : 'v3';
  return createHash('sha256').update(JSON.stringify([
    `phase2-schedule1a-business-tip-inventory-${digestVersion}`,
    input.taxProfileId,
    input.taxYear,
    input.sourceDocumentSha256,
    inventory,
  ]), 'utf8').digest('hex');
}
