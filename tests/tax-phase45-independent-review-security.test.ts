import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getPhase45ReviewFields,
  PHASE45_INDEPENDENT_REVIEW_TABLES,
} from '@/engines/tax/accuracy/phase45-independent-review-contract';

const root = process.cwd();
const initialMigration = readFileSync(path.join(root, 'supabase/migrations/20261023120000_phase45_independent_source_review.sql'), 'utf8');
const migration = readFileSync(path.join(root, 'supabase/migrations/20261024010000_phase3_business_recipient_independent_review.sql'), 'utf8');
const route = readFileSync(path.join(root, 'src/app/api/ms-admin/tax-reviews/phase45-facts/route.ts'), 'utf8');

describe('Phase 3/4/5 independent source review security contract', () => {
  it('keeps the database field allowlist in parity with every typed persisted fact field', () => {
    for (const table of PHASE45_INDEPENDENT_REVIEW_TABLES) {
      expect(migration).toContain(`WHEN '${table}' THEN`);
      for (const field of getPhase45ReviewFields(table)) {
        expect(migration).toContain(`'${field.field}'`);
      }
    }
  });

  it('restricts ledger writes, enforces owner/source identity, and rejects mutations', () => {
    expect(initialMigration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase45_independent_reviews TO service_role');
    expect(initialMigration).toContain('GRANT SELECT ON TABLE public.tax_phase45_independent_reviews TO authenticated');
    expect(initialMigration).toContain('app_private.can_access_tax_profile(tax_profile_id)');
    expect(initialMigration).toContain('tr_tax_phase45_independent_reviews_append_only');
    expect(migration).toContain('owner_user_id = NEW.reviewed_by');
    expect(migration).toContain('record_profile_id IS DISTINCT FROM NEW.tax_profile_id');
    expect(migration).toContain('a.source_record_table = NEW.source_record_table');
    expect(migration).toContain('a.source_record_id = NEW.source_record_id');
    expect(migration).toContain('a.source_kind = expected_source_kind');
    expect(migration).toContain('d.checksum_sha256 = a.sha256_at_link');
    expect(initialMigration).toContain("'reviewer_matches_source'");
    expect(initialMigration).toContain("'reviewer_conflicts_with_source'");
    expect(initialMigration).toContain("'reviewer_unable_to_reconcile'");
    expect(migration).toContain('owner_user_id = NEW.reviewed_by');
    expect(migration).toContain('record_recipient NOT IN (\'primary\', \'spouse\')');
    expect(migration).toContain("WHEN NEW.source_record_table = 'tax_businesses' THEN 'schedule_c'");
  });

  it('requires a tax reviewer, rechecks private bytes, and persists only digests and outcomes', () => {
    expect(route).toContain("requireAdminRole(['tax-reviewer'])");
    expect(route).toContain('owner.user_id === actor.actorId');
    expect(route).toContain('verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)');
    expect(route).toContain('.from(\'tax_phase45_independent_reviews\')');
    expect(route).toContain('reported_value_sha256: reportedValueDigest');
    expect(route).toContain('observed_value_sha256: observedValueDigest');
    expect(route).not.toContain('observed_value: observedValue');
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
  });
});
