import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024230100_phase2_schedule1a_business_tip_inventory_attestations.sql'), 'utf8');
const allYearMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024235400_phase3_schedule_f_inventory_all_years.sql'), 'utf8');
const scheduleFBindingMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024235500_phase3_schedule_f_inventory_binding_all_years.sql'), 'utf8');
const informationReturnMigration = readFileSync(path.join(repoRoot, 'supabase', 'migrations', '20261024235100_phase2_business_tip_inventory_1099_crosswalk.sql'), 'utf8');
const ownerRoute = readFileSync(path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'business-tip-inventory', 'route.ts'), 'utf8');
const reviewerRoute = readFileSync(path.join(repoRoot, 'src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-schedule1a-business-tip-inventories', 'route.ts'), 'utf8');
const ownerUi = readFileSync(path.join(repoRoot, 'src', 'features', 'dashboard', 'components', 'phase2-schedule1a-business-tip-inventory-workspace.tsx'), 'utf8');
const reviewerUi = readFileSync(path.join(repoRoot, 'src', 'features', 'admin', 'components', 'phase2-schedule1a-business-tip-inventory-review.tsx'), 'utf8');

describe('Phase 2 Schedule 1-A activity inventory evidence boundary', () => {
  it('stores exact-year owner attestations and reviewer comparisons as append-only, owner-scoped records', () => {
    expect(migration).toContain('CHECK (tax_year IN (2025, 2026))');
    expect(migration).toContain('source_document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE RESTRICT');
    expect(migration).toContain('source_user_id IS DISTINCT FROM profile_owner_id');
    expect(migration).toContain('source_checksum IS DISTINCT FROM NEW.source_document_sha256');
    expect(migration).toContain('NEW.created_by <> profile_owner_id');
    expect(migration).toContain('NEW.reviewed_by = profile_owner_id');
    expect(migration).toContain('CREATE TRIGGER tr_phase2_schedule1a_business_tip_inventory_append_only');
    expect(migration).toContain('CREATE TRIGGER tr_phase2_schedule1a_business_tip_inventory_reviews_append_only');
    expect(migration).toContain('ALTER TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('ALTER TABLE public.tax_phase2_schedule1a_business_tip_inventory_reviews ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_phase2_schedule1a_business_tip_inventory_attestations TO authenticated;');
    expect(migration).not.toMatch(/GRANT\s+.*\bINSERT\b.*\bTO\s+authenticated/i);
    expect(migration).toContain('A matching tax-reviewer comparison confirms only the submitted inventory transcription');
    expect(allYearMigration).toContain('CHECK (tax_year IN (2024, 2025, 2026))');
    expect(allYearMigration).toContain('NEW.tax_year NOT IN (2024, 2025, 2026)');
    expect(allYearMigration).toContain('2024 activity coverage must not record tip amounts.');
    expect(allYearMigration).toContain('IF NEW.tax_year IN (2024, 2025, 2026) THEN');
    expect(scheduleFBindingMigration).toContain('tax_year IN (2024, 2025, 2026)');
    expect(scheduleFBindingMigration).toContain('legacy 2024 unbound rows remain readable and are treated as stale.');
  });

  it('requires full saved Schedule C identity coverage and rehashes owner-uploaded document bytes before saving', () => {
    expect(ownerRoute).toContain('loadCurrentPhase2BusinessTipInventorySources(admin, profile.taxProfileId, payload.taxYear)');
    expect(ownerRoute).toContain('phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(inventory, businesses)');
    expect(ownerRoute).toContain('phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources');
    expect(informationReturnMigration).toContain("'business-tip-inventory-v3'");
    expect(informationReturnMigration).toContain('public.business_profiles');
    expect(informationReturnMigration).toContain('public.rental_properties');
    expect(informationReturnMigration).toContain('public.tax_1099_forms');
    expect(informationReturnMigration).toContain('every current business-profile, rental-property, and Form 1099 record exactly once');
    expect(informationReturnMigration).toContain('SECURITY INVOKER');
    expect(ownerRoute).toContain("admin.storage.from('documents').download(document.storage_path)");
    expect(ownerRoute).toContain("createHash('sha256')");
    expect(ownerRoute).toContain('attests_complete_inventory: payload.attestsCompleteInventory');
    expect(ownerRoute).toContain('calculationPermitted: false');
    expect(ownerRoute).toContain('verifiedFactCount: 0');
    expect(ownerRoute).not.toMatch(/calculationPermitted:\s*true/);
    expect(ownerUi).toContain('Schedule C, E, and F');
    expect(ownerUi).toContain('Reconcile saved business, rental, and Form 1099 records');
    expect(ownerUi).toContain('Blank means unresolved');
    expect(ownerUi).toContain('2026 remains draft-only');
    expect(ownerUi).toContain('Tip amount: not applicable for 2024.');
    expect(ownerUi).toContain('taxYear === 2024 ? null : centsFromDollars(activity.tipAmount)');
  });

  it('restricts independent inventory review to current, checksum-verified, non-owner records', () => {
    expect(reviewerRoute).toContain("requireAdminRole(['tax-reviewer'])");
    expect(reviewerRoute).toContain('owner.user_id === actor.actorId');
    expect(reviewerRoute).toContain('latest?.id !== inventory.id');
    expect(reviewerRoute).toContain('payload.observedInventory');
    expect(reviewerRoute).toContain('observed_inventory_sha256: observedDigest');
    expect(reviewerRoute).not.toContain('phase2-business-tip-inventory-review-conflict-v1');
    expect(reviewerRoute).toContain('await verifyDocumentBytes(admin, document, inventory.source_document_sha256)');
    expect(reviewerRoute).toContain('reviewer_role: actor.role');
    expect(reviewerRoute).toContain('calculationPermitted: false');
    expect(reviewerRoute).toContain('verifiedFactCount: 0');
    expect(reviewerUi).toContain('Matches source');
    expect(reviewerUi).toContain('Conflicts');
    expect(reviewerUi).toContain('Unable to reconcile');
    expect(reviewerUi).toContain('full independently transcribed list');
    expect(reviewerUi).toContain('does not prove that no activity or tip source was omitted');
    expect(reviewerUi).not.toMatch(/calculationPermitted:\s*true/);
  });
});
