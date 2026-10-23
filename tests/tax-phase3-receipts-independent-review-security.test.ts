import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS,
  phase3ReceiptFieldDigest,
  phase3ReceiptValueDigest,
} from '@/engines/tax/accuracy/phase3-receipts-independent-review-contract';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';

const route = readFileSync('src/app/api/ms-admin/tax-reviews/phase3-receipts/route.ts', 'utf8');
const service = readFileSync('src/services/tax-engine/persisted-phase3-receipts-independent-review-service.ts', 'utf8');
const readiness = readFileSync('src/engines/tax/accuracy/federal-return-readiness.ts', 'utf8');
const migration = readFileSync('supabase/migrations/20261022194334_phase3_receipts_independent_source_review.sql', 'utf8');

describe('Phase 3 independent Schedule C receipt review security boundary', () => {
  it('allows receipt amounts and typed Part III fields and binds digests to profile, year, record, and field', () => {
    expect(PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS.map((item) => item.field)).toEqual([
      'gross_sales_or_receipts_cents',
      'returns_and_allowances_cents',
      'chargebacks_cents',
      'unreported_cash_receipts_cents',
      'payment_platform_gross_cents',
      'payment_platform_fees_deducted_cents',
      'nominee_distributions_cents',
      'cost_of_goods_sold_cents',
      'other_business_income_cents',
      ...PHASE3_COGS_WORKPAPER_FIELDS.map((field) => field.column),
    ]);
    const digest = phase3ReceiptValueDigest({
      taxProfileId: 'profile-a',
      taxYear: 2025,
      receiptRecordId: 'receipt-a',
      sourceField: 'gross_sales_or_receipts_cents',
      valueCents: 12_345,
    });
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(phase3ReceiptValueDigest({
      taxProfileId: 'profile-b',
      taxYear: 2025,
      receiptRecordId: 'receipt-a',
      sourceField: 'gross_sales_or_receipts_cents',
      valueCents: 12_345,
    })).not.toBe(digest);
    expect(phase3ReceiptValueDigest({
      taxProfileId: 'profile-a',
      taxYear: 2025,
      receiptRecordId: 'receipt-a',
      sourceField: 'gross_sales_or_receipts_cents',
      valueCents: -1,
    })).toBeNull();
    const nullCogsDigest = phase3ReceiptFieldDigest({
      taxProfileId: 'profile-a',
      taxYear: 2025,
      receiptRecordId: 'receipt-a',
      sourceField: 'beginning_inventory_cents',
      value: null,
    });
    expect(nullCogsDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(phase3ReceiptFieldDigest({
      taxProfileId: 'profile-a',
      taxYear: 2025,
      receiptRecordId: 'receipt-a',
      sourceField: 'beginning_inventory_cents',
      value: -1,
    })).toBeNull();
  });

  it('requires the separate reviewer role, self-review exclusion, exact source link, and byte recheck', () => {
    expect(route).toContain("requireAdminRole(['tax-reviewer'])");
    expect(route).toContain('owner.user_id === actor.actorId');
    expect(route).toContain("artifact.source_record_table !== 'tax_business_receipts'");
    expect(route).toContain("artifact.source_kind !== 'schedule_c'");
    expect(route).toContain('verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)');
    expect(route).toContain('.createSignedUrl(linked.document.storage_path, 300)');
    expect(route).toContain(".from('tax_phase3_receipts_independent_reviews')");
    expect(route).toContain('observed_value_sha256: observedValueSha256');
    expect(route).not.toContain('observed_amount_cents:');
  });

  it('keeps the reviewer ledger append-only and owner-readable under explicit RLS grants', () => {
    expect(migration).toContain('ALTER TABLE public.tax_phase3_receipts_independent_reviews ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_phase3_receipts_independent_reviews TO authenticated');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase3_receipts_independent_reviews TO service_role');
    expect(migration).toContain('USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)))');
    expect(migration).toContain('BEFORE UPDATE OR DELETE ON public.tax_phase3_receipts_independent_reviews');
    expect(migration).toContain("NEW.reviewer_role <> 'tax-reviewer'");
    expect(migration).toContain('owner_user_id = NEW.reviewed_by');
    expect(migration).toContain("a.source_record_table = 'tax_business_receipts'");
    expect(migration).toContain("a.source_kind = 'schedule_c'");
    expect(migration).toContain('d.checksum_sha256 = a.sha256_at_link');
    expect(migration).not.toContain('GRANT INSERT, UPDATE, DELETE ON TABLE public.tax_phase3_receipts_independent_reviews TO authenticated');
  });

  it('exposes only comparison counts to readiness and preserves false calculation permission', () => {
    expect(service).toContain('loadPersistedPhase3ReceiptIndependentReviewSummary');
    expect(service).toContain('currentComparisonCount');
    expect(service).toContain('calculationPermitted: false');
    expect(service).toContain('verifiedFactCount: 0');
    expect(service).not.toContain('observed_value_sha256:');
    expect(readiness).toContain('phase3ReceiptIndependentSourceReview.blockers');
    expect(readiness).toContain('calculationPermitted: false');
    expect(readiness).toContain('federalTaxLiabilityCents: null');
  });
});
