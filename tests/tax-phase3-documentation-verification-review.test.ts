import { describe, expect, it } from 'vitest';
import { phase3DocumentationVerificationBlockers } from '@/services/tax-engine/phase3-documentation-verification-review';

describe('Phase 3 documentation verification review', () => {
  it('does not treat a true expense or vehicle boolean as independent source review', () => {
    const blockers = phase3DocumentationVerificationBlockers(
      [{ id: 'expense-1', documentation_verified: true }],
      [{ id: 'vehicle-1', documentation_verified: true }],
    );

    expect(blockers).toEqual([
      '2 Phase 3 expense/vehicle record(s) assert documentation_verified=true, but this boolean does not identify a reviewer or establish field-level source-document reconciliation.',
    ]);
  });

  it('adds no attestation blocker when neither ledger contains a true flag', () => {
    expect(phase3DocumentationVerificationBlockers(
      [{ documentation_verified: false }],
      [{ documentation_verified: null }],
    )).toEqual([]);
  });
});
