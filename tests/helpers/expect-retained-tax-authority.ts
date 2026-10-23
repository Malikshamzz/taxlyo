import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect } from 'vitest';

interface RetainedTaxAuthorityEvidence {
  readonly id: string;
  readonly sourceEvidenceStatus?: string;
  readonly contentSha256?: string;
  readonly immutableSnapshotRef?: string;
}

/** Confirms a verified authority is backed by the exact checked-in source bytes. */
export function expectRetainedTaxAuthorityMatchesSnapshot(authority: RetainedTaxAuthorityEvidence): void {
  expect(authority.sourceEvidenceStatus, authority.id).toBe('verified_snapshot');
  expect(authority.contentSha256, authority.id).toMatch(/^[a-f0-9]{64}$/);

  const snapshotRef = authority.immutableSnapshotRef;
  if (!snapshotRef) {
    throw new Error(`Verified tax authority ${authority.id} has no immutable snapshot reference.`);
  }

  const snapshotPath = resolve(process.cwd(), snapshotRef);
  expect(existsSync(snapshotPath), authority.id).toBe(true);
  const actualSha256 = createHash('sha256').update(readFileSync(snapshotPath)).digest('hex');
  expect(actualSha256, authority.id).toBe(authority.contentSha256);
}
