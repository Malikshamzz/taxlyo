import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bindFarmPartnershipK1InventorySources,
  farmPartnershipK1InventoryDigest,
  farmPartnershipK1InventoryInputSchema,
  farmPartnershipK1InventorySchema,
  PHASE3_FARM_K1_AUTHORITIES,
  PHASE3_FARM_K1_INVENTORY_V1_VERSION,
  PHASE3_FARM_K1_INVENTORY_VERSION,
  type FarmPartnershipK1InventoryInput,
  type FarmK1TaxYear,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';

const root = process.cwd();
const coverageDocumentId = '51000000-0000-4000-8000-000000000001';
const k1DocumentId = '51000000-0000-4000-8000-000000000002';
const entryId = '51000000-0000-4000-8000-000000000003';
const profileId = '51000000-0000-4000-8000-000000000004';
const coverageHash = 'a'.repeat(64);
const k1Hash = 'b'.repeat(64);

function inputForYear(taxYear: FarmK1TaxYear, coverageStatus: FarmPartnershipK1InventoryInput['coverageStatus'] = 'complete_with_k1s'): FarmPartnershipK1InventoryInput {
  return {
    schemaVersion: PHASE3_FARM_K1_INVENTORY_VERSION,
    taxYear,
    coverageStatus,
    coverageSource: { documentId: coverageDocumentId, pageStart: 1, pageEnd: 2 },
    entries: coverageStatus === 'complete_no_k1s' ? [] : [{
      entryId,
      partnershipName: 'North Farm Partnership',
      partnershipEIN: '123456789',
      partnershipTaxPeriodStart: `${taxYear}-01-01`,
      partnershipTaxPeriodEnd: `${taxYear}-12-31`,
      recipient: 'primary',
      farmTradeStatus: 'farm',
      partnerStatus: 'general_partner',
      finalK1: false,
      amendedK1: false,
      box14CodeA: { status: 'reported', amountDollars: -1250 },
      box14CodeB: { status: 'blank', amountDollars: null },
      box14CodeC: { status: 'unresolved', amountDollars: null },
      box20CodeAQ: { status: 'reported', amountDollars: 750 },
      source: { documentId: k1DocumentId, pageStart: 3, pageEnd: 4 },
    }],
  };
}

describe('Phase 3 farm partnership Schedule K-1 inventory contract', () => {
  it.each([2024, 2025, 2026] as const)('accepts explicit year-bound reported facts for tax year %s', (taxYear) => {
    const facts = inputForYear(taxYear);
    expect(farmPartnershipK1InventoryInputSchema.parse(facts)).toEqual(facts);
  });

  it('keeps complete no-K-1 coverage explicit and distinct from unresolved coverage', () => {
    expect(inputForYear(2024, 'complete_no_k1s').entries).toEqual([]);
    expect(() => farmPartnershipK1InventoryInputSchema.parse({
      ...inputForYear(2024), coverageStatus: 'complete_no_k1s',
    })).toThrow();
    expect(() => farmPartnershipK1InventoryInputSchema.parse({
      ...inputForYear(2024, 'complete_no_k1s'), coverageStatus: 'complete_with_k1s',
    })).toThrow();
    expect(inputForYear(2024, 'unresolved').coverageStatus).toBe('unresolved');
  });

  it('preserves reported negative amounts while distinguishing blank, unresolved, and explicit zero', () => {
    const facts = inputForYear(2025);
    const amounts = facts.entries[0];
    expect(amounts?.box14CodeA).toEqual({ status: 'reported', amountDollars: -1250 });
    expect(amounts?.box14CodeB).toEqual({ status: 'blank', amountDollars: null });
    expect(amounts?.box14CodeC).toEqual({ status: 'unresolved', amountDollars: null });
    const withZero = { ...facts, entries: facts.entries.map((entry) => ({ ...entry, box14CodeC: { status: 'reported' as const, amountDollars: 0 } })) };
    expect(farmPartnershipK1InventoryInputSchema.parse(withZero).entries[0]?.box14CodeC).toEqual({ status: 'reported', amountDollars: 0 });
  });

  it('requires nonnegative code AQ in v2 and retains strict read support for historical v1 records', () => {
    const facts = inputForYear(2025);
    const entry = facts.entries[0]!;
    expect(() => farmPartnershipK1InventoryInputSchema.parse({ ...facts, entries: [{ ...entry, box20CodeAQ: { status: 'reported', amountDollars: -1 } }] })).toThrow();
    expect(() => farmPartnershipK1InventoryInputSchema.parse({ ...facts, entries: [{ ...entry, box20CodeAQ: undefined }] })).toThrow();

    const legacyInput = inputForYear(2024);
    const legacy = {
      ...legacyInput,
      schemaVersion: PHASE3_FARM_K1_INVENTORY_V1_VERSION,
      coverageSource: { ...legacyInput.coverageSource, documentSha256: coverageHash },
      entries: legacyInput.entries.map(({ box20CodeAQ, ...row }) => {
        void box20CodeAQ;
        return { ...row, source: { ...row.source, documentSha256: k1Hash } };
      }),
    };
    expect(farmPartnershipK1InventorySchema.parse(legacy)).toEqual(legacy);
    const legacyDigest = farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts: legacy });
    expect(legacyDigest).toBe(createHash('sha256').update(JSON.stringify({
      version: PHASE3_FARM_K1_INVENTORY_V1_VERSION,
      taxProfileId: profileId,
      facts: { ...legacy, entries: [...legacy.entries].sort((left, right) => left.entryId.localeCompare(right.entryId)) },
    })).digest('hex'));
  });

  it('rejects duplicate K-1 identifiers, malformed EINs, and unsafe amounts', () => {
    const facts = inputForYear(2025);
    const entry = facts.entries[0]!;
    expect(() => farmPartnershipK1InventoryInputSchema.parse({ ...facts, entries: [entry, entry] })).toThrow();
    expect(() => farmPartnershipK1InventoryInputSchema.parse({ ...facts, entries: [{ ...entry, partnershipEIN: '12345' }] })).toThrow();
    expect(() => farmPartnershipK1InventoryInputSchema.parse({ ...facts, entries: [{ ...entry, box14CodeA: { status: 'reported', amountDollars: Number.MAX_SAFE_INTEGER + 1 } }] })).toThrow();
    expect(() => farmPartnershipK1InventoryInputSchema.parse({ ...facts, entries: [{ ...entry, source: { ...entry.source, pageStart: 5, pageEnd: 4 } }] })).toThrow();
  });

  it('binds every source checksum and taxpayer profile into the inventory digest', () => {
    const facts = bindFarmPartnershipK1InventorySources(inputForYear(2025), new Map([
      [coverageDocumentId, coverageHash], [k1DocumentId, k1Hash],
    ]));
    expect(farmPartnershipK1InventorySchema.parse(facts)).toEqual(facts);
    const digest = farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts });
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(farmPartnershipK1InventoryDigest({ taxProfileId: `${profileId}-other`, facts })).not.toBe(digest);
    expect(farmPartnershipK1InventoryDigest({
      taxProfileId: profileId,
      facts: { ...facts, coverageSource: { ...facts.coverageSource, documentSha256: 'c'.repeat(64) } },
    })).not.toBe(digest);
  });

  it('makes inventory digest independent of row ordering but sensitive to each row value', () => {
    const facts = bindFarmPartnershipK1InventorySources({
      ...inputForYear(2024),
      entries: [
        ...inputForYear(2024).entries,
        { ...inputForYear(2024).entries[0]!, entryId: '51000000-0000-4000-8000-000000000005', partnershipName: 'East Farm Partnership' },
      ],
    }, new Map([[coverageDocumentId, coverageHash], [k1DocumentId, k1Hash]]));
    const reversed = { ...facts, entries: [...facts.entries].reverse() };
    expect(farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts })).toBe(farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts: reversed }));
    const edited = { ...facts, entries: facts.entries.map((entry, index) => index === 0 ? { ...entry, box14CodeA: { status: 'reported' as const, amountDollars: 0 } } : entry) };
    expect(farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts: edited })).not.toBe(farmPartnershipK1InventoryDigest({ taxProfileId: profileId, facts }));
  });

  it('pins final 2024/2025 sources and marks 2026 draft-only with no year-specific partner instructions', () => {
    const snapshots = [
      ['2024', 'f1065sk1--2024.pdf', PHASE3_FARM_K1_AUTHORITIES[2024].formSha256],
      ['2024', 'i1065sk1--2024.pdf', PHASE3_FARM_K1_AUTHORITIES[2024].partnerInstructionsSha256],
      ['2025', 'f1065sk1--2025.pdf', PHASE3_FARM_K1_AUTHORITIES[2025].formSha256],
      ['2025', 'i1065sk1--2025.pdf', PHASE3_FARM_K1_AUTHORITIES[2025].partnerInstructionsSha256],
      ['2026', 'f1065sk1--2026-draft.pdf', PHASE3_FARM_K1_AUTHORITIES[2026].formSha256],
    ] as const;
    for (const [year, file, expected] of snapshots) {
      const bytes = readFileSync(path.join(root, 'docs/accuracy-samples/source-snapshots', year, file));
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(expected);
    }
    expect(PHASE3_FARM_K1_AUTHORITIES[2024].sourceState).toBe('final_form');
    expect(PHASE3_FARM_K1_AUTHORITIES[2025].sourceState).toBe('final_form');
    expect(PHASE3_FARM_K1_AUTHORITIES[2026]).toMatchObject({ sourceState: 'draft_only', partnerInstructionsUrl: null, partnerInstructionsSha256: null });
  });
});

