import { createHash } from 'node:crypto';
import { z } from 'zod';

export const PHASE3_FARM_K1_INVENTORY_V1_VERSION = 'phase3-farm-k1-inventory-v1' as const;
export const PHASE3_FARM_K1_INVENTORY_VERSION = 'phase3-farm-k1-inventory-v2' as const;
export type FarmK1TaxYear = 2024 | 2025 | 2026;

export const PHASE3_FARM_K1_AUTHORITIES = {
  2024: {
    sourceState: 'final_form',
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1065sk1--2024.pdf',
    formSha256: '58e55bd504214d6678801fda33917a851fbdf6e26e7140fc9d1bc3d5b7902f9f',
    partnerInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1065sk1--2024.pdf',
    partnerInstructionsSha256: '0b2fc2110bf629d7a0b46b04c5ff05a9f82feb5a6ea2b267434cc3dcc9ce968c',
  },
  2025: {
    sourceState: 'final_form',
    formUrl: 'https://www.irs.gov/pub/irs-prior/f1065sk1--2025.pdf',
    formSha256: '66098d4d48537ce2dac1f093d6351567957896e5843d8c524823b380068f6547',
    partnerInstructionsUrl: 'https://www.irs.gov/pub/irs-prior/i1065sk1--2025.pdf',
    partnerInstructionsSha256: '659063e0aaa36e445cc58409c164c3376054eeb05f9184ef142392942bf2cfbb',
  },
  2026: {
    sourceState: 'draft_only',
    formUrl: 'https://www.irs.gov/pub/irs-dft/f1065sk1--dft.pdf',
    formSha256: 'c3e8bc815c3b38cfcd2f583f2b8ee7865d651ff22d012b21ae5f6404a03c5b0a',
    partnerInstructionsUrl: null,
    partnerInstructionsSha256: null,
  },
} as const;

const amountEntrySchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountDollars: z.number().int().safe() }).strict(),
  z.object({ status: z.literal('blank'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const nonnegativeAmountEntrySchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('reported'), amountDollars: z.number().int().safe().min(0) }).strict(),
  z.object({ status: z.literal('blank'), amountDollars: z.null() }).strict(),
  z.object({ status: z.literal('unresolved'), amountDollars: z.null() }).strict(),
]);

const inputSourceSchema = z.object({
  documentId: z.uuid(),
  pageStart: z.number().int().min(1).max(300),
  pageEnd: z.number().int().min(1).max(300),
}).strict().superRefine((source, context) => {
  if (source.pageEnd < source.pageStart) context.addIssue({ code: 'custom', path: ['pageEnd'], message: 'Source end page must be at or after the start page.' });
});

const persistedSourceSchema = inputSourceSchema.extend({ documentSha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

const inputEntryV1Schema = z.object({
  entryId: z.uuid(),
  partnershipName: z.string().trim().min(1).max(255),
  partnershipEIN: z.string().regex(/^\d{9}$/),
  partnershipTaxPeriodStart: z.iso.date(),
  partnershipTaxPeriodEnd: z.iso.date(),
  recipient: z.enum(['primary', 'spouse', 'unresolved']),
  farmTradeStatus: z.enum(['farm', 'nonfarm', 'unresolved']),
  partnerStatus: z.enum(['general_partner', 'limited_partner', 'other', 'unresolved']),
  finalK1: z.boolean(),
  amendedK1: z.boolean(),
  box14CodeA: amountEntrySchema,
  box14CodeB: amountEntrySchema,
  box14CodeC: amountEntrySchema,
  source: inputSourceSchema,
}).strict().superRefine((entry, context) => {
  if (entry.partnershipTaxPeriodEnd < entry.partnershipTaxPeriodStart) {
    context.addIssue({ code: 'custom', path: ['partnershipTaxPeriodEnd'], message: 'Partnership tax-period end must be at or after the start.' });
  }
});

const inputEntryV2Schema = inputEntryV1Schema.safeExtend({ box20CodeAQ: nonnegativeAmountEntrySchema }).strict();
const persistedEntryV1Schema = inputEntryV1Schema.safeExtend({ source: persistedSourceSchema }).strict();
const persistedEntryV2Schema = inputEntryV2Schema.safeExtend({ source: persistedSourceSchema }).strict();

const inventoryStatusSchema = z.enum(['complete_with_k1s', 'complete_no_k1s', 'unresolved']);

const commonFields = {
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  coverageStatus: inventoryStatusSchema,
};

const persistedInventoryV1Schema = z.object({
  ...commonFields,
  schemaVersion: z.literal(PHASE3_FARM_K1_INVENTORY_V1_VERSION),
  coverageSource: persistedSourceSchema,
  entries: z.array(persistedEntryV1Schema).max(250),
}).strict().superRefine(validateInventoryCompleteness);

const persistedInventoryV2Schema = z.object({
  ...commonFields,
  schemaVersion: z.literal(PHASE3_FARM_K1_INVENTORY_VERSION),
  coverageSource: persistedSourceSchema,
  entries: z.array(persistedEntryV2Schema).max(250),
}).strict().superRefine(validateInventoryCompleteness);

export const farmPartnershipK1InventoryInputSchema = z.object({
  ...commonFields,
  schemaVersion: z.literal(PHASE3_FARM_K1_INVENTORY_VERSION),
  coverageSource: inputSourceSchema,
  entries: z.array(inputEntryV2Schema).max(250),
}).strict().superRefine(validateInventoryCompleteness);

/** V1 remains readable so append-only historical records retain their original digest. */
export const farmPartnershipK1InventorySchema = z.union([
  persistedInventoryV1Schema,
  persistedInventoryV2Schema,
]);

function validateInventoryCompleteness(
  inventory: { readonly coverageStatus: z.infer<typeof inventoryStatusSchema>; readonly entries: readonly unknown[] },
  context: z.RefinementCtx,
) {
  if (inventory.coverageStatus === 'complete_with_k1s' && inventory.entries.length === 0) {
    context.addIssue({ code: 'custom', path: ['entries'], message: 'A complete inventory with K-1 sources must list at least one partnership K-1.' });
  }
  if (inventory.coverageStatus === 'complete_no_k1s' && inventory.entries.length !== 0) {
    context.addIssue({ code: 'custom', path: ['entries'], message: 'A no-K-1 inventory cannot contain partnership entries.' });
  }
  const ids = inventory.entries.flatMap((entry) => {
    if (entry !== null && typeof entry === 'object' && 'entryId' in entry && typeof entry.entryId === 'string') return [entry.entryId];
    return [];
  });
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: 'custom', path: ['entries'], message: 'Each listed Schedule K-1 must have a unique entry identifier.' });
  }
}

export type FarmPartnershipK1InventoryInput = z.infer<typeof farmPartnershipK1InventoryInputSchema>;
export type FarmPartnershipK1Inventory = z.infer<typeof farmPartnershipK1InventorySchema>;
export type FarmPartnershipK1InventoryV2 = z.infer<typeof persistedInventoryV2Schema>;
export type FarmK1ReportedAmount = z.infer<typeof amountEntrySchema>;

export function farmK1Box20CodeAQTranscriptionComplete(facts: FarmPartnershipK1Inventory): boolean {
  return facts.schemaVersion === PHASE3_FARM_K1_INVENTORY_VERSION
    && facts.entries.every((entry) => 'box20CodeAQ' in entry && entry.box20CodeAQ.status !== 'unresolved');
}

export function bindFarmPartnershipK1InventorySources(
  input: FarmPartnershipK1InventoryInput,
  documentChecksums: ReadonlyMap<string, string>,
): FarmPartnershipK1InventoryV2 {
  const checksumFor = (documentId: string) => documentChecksums.get(documentId) ?? '';
  return persistedInventoryV2Schema.parse({
    ...input,
    coverageSource: {
      ...input.coverageSource,
      documentSha256: checksumFor(input.coverageSource.documentId),
    },
    entries: input.entries.map((entry) => ({
      ...entry,
      source: { ...entry.source, documentSha256: checksumFor(entry.source.documentId) },
    })),
  });
}

export function farmPartnershipK1InventoryDigest(input: {
  readonly taxProfileId: string;
  readonly facts: FarmPartnershipK1Inventory;
}): string {
  const normalizedFacts = {
    ...input.facts,
    entries: [...input.facts.entries].sort((left, right) => left.entryId.localeCompare(right.entryId)),
  };
  return createHash('sha256').update(JSON.stringify({
    version: input.facts.schemaVersion,
    taxProfileId: input.taxProfileId,
    facts: normalizedFacts,
  })).digest('hex');
}

