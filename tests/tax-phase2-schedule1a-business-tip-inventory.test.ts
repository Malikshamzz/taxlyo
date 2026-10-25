import { describe, expect, it } from 'vitest';
import {
  normalizePhase2Schedule1ABusinessTipInventory,
  phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources,
  phase2Schedule1ABusinessTipInventoryDigest,
  phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';
import {
  businessTipInventoryTaxYearQuerySchema,
  saveBusinessTipInventorySchema,
} from '@/schemas/phase2-schedule1a-business-tip-inventory.schemas';

const profileId = '00000000-0000-4000-8000-000000000101';
const businessId = '00000000-0000-4000-8000-000000000102';
const sourceHash = 'a'.repeat(64);

const activity = {
  kind: 'schedule_c' as const,
  businessRecordId: businessId,
  activityName: 'Sunrise Consulting',
  recipient: 'primary' as const,
  reportedTipIncomeCents: 0,
};
const activityId = '00000000-0000-4000-8000-000000000105';
const v2Activity = { ...activity, activityId, businessRecordUpdatedAt: '2025-02-01T00:00:00.000Z' };

function inventory(activities: readonly unknown[] = [activity]) {
  return { schemaVersion: 'business-tip-inventory-v1', activities };
}

describe('Schedule 1-A business-tip activity inventory contract', () => {
  it('keeps an explicit zero distinct from an unresolved tip amount', () => {
    const zero = phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2025, sourceDocumentSha256: sourceHash, inventory: inventory([activity]),
    });
    const unresolved = phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2025, sourceDocumentSha256: sourceHash,
      inventory: inventory([{ ...activity, reportedTipIncomeCents: null }]),
    });
    expect(zero).toMatch(/^[0-9a-f]{64}$/);
    expect(unresolved).toMatch(/^[0-9a-f]{64}$/);
    expect(unresolved).not.toBe(zero);
  });

  it('binds the digest to owner, year, source checksum, and a stable activity order', () => {
    const first = { ...activity, reportedTipIncomeCents: 250_000 };
    const second = {
      kind: 'schedule_e_rental' as const,
      businessRecordId: null,
      activityName: 'Pine Street Rental',
      recipient: 'spouse' as const,
      reportedTipIncomeCents: null,
    };
    const digest = phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2025, sourceDocumentSha256: sourceHash, inventory: inventory([first, second]),
    });
    expect(phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2025, sourceDocumentSha256: sourceHash, inventory: inventory([second, first]),
    })).toBe(digest);
    expect(phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2026, sourceDocumentSha256: sourceHash, inventory: inventory([first, second]),
    })).not.toBe(digest);
    expect(phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2025, sourceDocumentSha256: 'b'.repeat(64), inventory: inventory([first, second]),
    })).not.toBe(digest);
    expect(phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: '00000000-0000-4000-8000-000000000103', taxYear: 2025, sourceDocumentSha256: sourceHash, inventory: inventory([first, second]),
    })).not.toBe(digest);
    expect(phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2024, sourceDocumentSha256: sourceHash,
      inventory: { schemaVersion: 'business-tip-inventory-v3', activities: [{ ...v2Activity, reportedTipIncomeCents: null }], sourceRecordCrosswalk: [] },
    })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2Schedule1ABusinessTipInventoryDigest({
      taxProfileId: profileId, taxYear: 2024, sourceDocumentSha256: sourceHash,
      inventory: { schemaVersion: 'business-tip-inventory-v3', activities: [{ ...v2Activity, reportedTipIncomeCents: 0 }], sourceRecordCrosswalk: [] },
    })).toBeNull();
  });

  it('rejects duplicate activities, missing Schedule C identity, bad amounts, and unbounded lists', () => {
    expect(normalizePhase2Schedule1ABusinessTipInventory(inventory([activity, activity]))).toBeNull();
    expect(normalizePhase2Schedule1ABusinessTipInventory(inventory([{ ...activity, businessRecordId: null }]))).toBeNull();
    expect(normalizePhase2Schedule1ABusinessTipInventory(inventory([{ ...activity, reportedTipIncomeCents: -1 }]))).toBeNull();
    expect(normalizePhase2Schedule1ABusinessTipInventory(inventory(Array.from({ length: 101 }, (_, index) => ({
      kind: 'schedule_f', businessRecordId: null, activityName: `Farm ${index}`, recipient: 'primary', reportedTipIncomeCents: 0,
    }))))).toBeNull();
  });

  it('supports activity inventories for 2024-2026 while keeping 2024 tip amounts inapplicable', () => {
    expect(businessTipInventoryTaxYearQuerySchema.safeParse({ taxYear: 2024 }).success).toBe(true);
    expect(businessTipInventoryTaxYearQuerySchema.safeParse({ taxYear: 2027 }).success).toBe(false);
    expect(saveBusinessTipInventorySchema.safeParse({
      taxYear: 2025, schemaVersion: 'business-tip-inventory-v3', sourceDocumentId: businessId, attestsCompleteInventory: true,
      activities: [v2Activity], sourceRecordCrosswalk: [],
    }).success).toBe(true);
    expect(saveBusinessTipInventorySchema.safeParse({
      taxYear: 2024, schemaVersion: 'business-tip-inventory-v3', sourceDocumentId: businessId, attestsCompleteInventory: true,
      activities: [{ ...v2Activity, reportedTipIncomeCents: null }], sourceRecordCrosswalk: [],
    }).success).toBe(true);
    expect(saveBusinessTipInventorySchema.safeParse({
      taxYear: 2024, schemaVersion: 'business-tip-inventory-v3', sourceDocumentId: businessId, attestsCompleteInventory: true,
      activities: [v2Activity], sourceRecordCrosswalk: [],
    }).success).toBe(false);
    expect(saveBusinessTipInventorySchema.safeParse({
      taxYear: 2026, schemaVersion: 'business-tip-inventory-v3', sourceDocumentId: businessId, attestsCompleteInventory: false,
      activities: [v2Activity], sourceRecordCrosswalk: [],
    }).success).toBe(false);
  });

  it('requires each explicitly represented profile source to link to a listed activity', () => {
    const sourceRecordId = '00000000-0000-4000-8000-000000000106';
    const v2 = {
      schemaVersion: 'business-tip-inventory-v3',
      activities: [v2Activity],
      sourceRecordCrosswalk: [{
        sourceTable: 'business_profiles',
        sourceRecordId,
        sourceUpdatedAt: '2025-02-01T00:00:00.000Z',
        disposition: 'represented',
        activityId,
        reason: null,
      }],
    };
    expect(normalizePhase2Schedule1ABusinessTipInventory(v2)).not.toBeNull();
    expect(normalizePhase2Schedule1ABusinessTipInventory({
      ...v2,
      sourceRecordCrosswalk: [{ ...v2.sourceRecordCrosswalk[0], activityId: businessId }],
    })).toBeNull();
    expect(normalizePhase2Schedule1ABusinessTipInventory({
      ...v2,
      sourceRecordCrosswalk: [{ ...v2.sourceRecordCrosswalk[0], disposition: 'not_applicable', activityId: null, reason: 'Ended before 2025.' }],
    })).not.toBeNull();
    expect(saveBusinessTipInventorySchema.safeParse({
      taxYear: 2025,
      schemaVersion: 'business-tip-inventory-v3',
      sourceDocumentId: businessId,
      attestsCompleteInventory: true,
      activities: [v2Activity],
      sourceRecordCrosswalk: [{ ...v2.sourceRecordCrosswalk[0], activityId: '00000000-0000-4000-8000-000000000107' }],
    }).success).toBe(false);
  });

  it('invalidates inventory snapshots when a linked Schedule C, business profile, or rental row changes', () => {
    const normalized = normalizePhase2Schedule1ABusinessTipInventory({
      schemaVersion: 'business-tip-inventory-v3',
      activities: [v2Activity],
      sourceRecordCrosswalk: [
        { sourceTable: 'business_profiles', sourceRecordId: '00000000-0000-4000-8000-000000000106', sourceUpdatedAt: '2025-02-01T00:00:00.000Z', disposition: 'represented', activityId, reason: null },
        { sourceTable: 'rental_properties', sourceRecordId: '00000000-0000-4000-8000-000000000107', sourceUpdatedAt: '2025-02-02T00:00:00.000Z', disposition: 'not_applicable', activityId: null, reason: 'The dated source workpaper has no rental activity.' },
        { sourceTable: 'tax_1099_forms', sourceRecordId: '00000000-0000-4000-8000-000000000108', sourceUpdatedAt: '2025-02-03T00:00:00.000Z', disposition: 'represented', activityId, reason: null },
      ],
    });
    expect(phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(normalized, {
      businessProfiles: [{ id: '00000000-0000-4000-8000-000000000106', updatedAt: '2025-02-01T00:00:00.000Z' }],
      rentalProperties: [{ id: '00000000-0000-4000-8000-000000000107', updatedAt: '2025-02-02T00:00:00.000Z' }],
      informationReturns: [{ id: '00000000-0000-4000-8000-000000000108', updatedAt: '2025-02-03T00:00:00.000Z' }],
    })).toBe(true);
    expect(phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(normalized, {
      businessProfiles: [{ id: '00000000-0000-4000-8000-000000000106', updatedAt: '2025-02-03T00:00:00.000Z' }],
      rentalProperties: [{ id: '00000000-0000-4000-8000-000000000107', updatedAt: '2025-02-02T00:00:00.000Z' }],
      informationReturns: [{ id: '00000000-0000-4000-8000-000000000108', updatedAt: '2025-02-03T00:00:00.000Z' }],
    })).toBe(false);
    expect(phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(normalized, {
      businessProfiles: [{ id: '00000000-0000-4000-8000-000000000106', updatedAt: '2025-02-01T00:00:00.000Z' }],
      rentalProperties: [],
      informationReturns: [{ id: '00000000-0000-4000-8000-000000000108', updatedAt: '2025-02-03T00:00:00.000Z' }],
    })).toBe(false);
    expect(phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(
      normalizePhase2Schedule1ABusinessTipInventory({
        schemaVersion: 'business-tip-inventory-v2', activities: [v2Activity], sourceRecordCrosswalk: [],
      }),
      { businessProfiles: [], rentalProperties: [], informationReturns: [] },
    )).toBe(false);
    const scheduleCBusiness = [{ id: businessId, businessName: activity.activityName, recipient: activity.recipient, updatedAt: v2Activity.businessRecordUpdatedAt! }];
    expect(phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(normalized, scheduleCBusiness)).toBe(true);
    expect(phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(normalized, [{ ...scheduleCBusiness[0], updatedAt: '2025-02-03T00:00:00.000Z' }])).toBe(false);
    expect(phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(normalized, [])).toBe(false);
  });
});
