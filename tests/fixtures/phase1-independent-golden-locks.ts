import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type {
  QualifyingChildTiebreakerInput,
  QualifyingChildTiebreakerResult,
} from '@/engines/tax/accuracy/qualifying-child-tiebreaker';

export interface Phase1IndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: 2025;
  readonly authorityId: 'irs.pub-501.2025.qualifying-child-tiebreaker';
  readonly authoritySnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6';
  readonly sourceSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf';
  readonly sourceLocator: string;
  readonly input: QualifyingChildTiebreakerInput;
  readonly expected: Pick<
    QualifyingChildTiebreakerResult,
    'status' | 'currentTaxpayerMayTreatChildAsQualifyingChild' | 'winningClaimantId'
  >;
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1IndependentGoldenLock, 'fixtureFingerprint'>;

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-PUB501-2025-EX1-NONPARENT-HIGHER-AGI-001',
    revision: 1,
    taxYear: 2025,
    authorityId: 'irs.pub-501.2025.qualifying-child-tiebreaker',
    authoritySnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    sourceSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
    sourceLocator: 'Publication 501 (2025), Qualifying Child of More Than One Person, Example 1, PDF page 15',
    input: {
      taxYear: 2025,
      otherClaimantsInventoryComplete: true,
      currentTaxpayer: {
        id: 'grandparent-return',
        qualifiesAsQualifyingChild: true,
        parentCount: 0,
        jointReturnOfBothParents: false,
        claimsChild: true,
        adjustedGrossIncomeDollars: 15_000,
        nightsWithChild: 365,
      },
      otherClaimants: [{
        id: 'adult-parent-return',
        qualifiesAsQualifyingChild: true,
        parentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: false,
        adjustedGrossIncomeDollars: 9_000,
        nightsWithChild: 365,
      }],
    },
    expected: {
      status: 'resolved',
      currentTaxpayerMayTreatChildAsQualifyingChild: true,
      winningClaimantId: 'grandparent-return',
    },
  },
  {
    id: 'PH1-GOLD-PUB501-2025-EX2-PARENT-HIGHER-AGI-002',
    revision: 1,
    taxYear: 2025,
    authorityId: 'irs.pub-501.2025.qualifying-child-tiebreaker',
    authoritySnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    sourceSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
    sourceLocator: 'Publication 501 (2025), Qualifying Child of More Than One Person, Example 2, PDF page 15',
    input: {
      taxYear: 2025,
      otherClaimantsInventoryComplete: true,
      currentTaxpayer: {
        id: 'grandparent-return',
        qualifiesAsQualifyingChild: true,
        parentCount: 0,
        jointReturnOfBothParents: false,
        claimsChild: true,
        adjustedGrossIncomeDollars: 15_000,
        nightsWithChild: 365,
      },
      otherClaimants: [{
        id: 'adult-parent-return',
        qualifiesAsQualifyingChild: true,
        parentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: false,
        adjustedGrossIncomeDollars: 18_000,
        nightsWithChild: 365,
      }],
    },
    expected: {
      status: 'resolved',
      currentTaxpayerMayTreatChildAsQualifyingChild: false,
      winningClaimantId: 'adult-parent-return',
    },
  },
  {
    id: 'PH1-GOLD-PUB501-2025-EX3-PARENT-PRIORITY-003',
    revision: 1,
    taxYear: 2025,
    authorityId: 'irs.pub-501.2025.qualifying-child-tiebreaker',
    authoritySnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    sourceSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
    sourceLocator: 'Publication 501 (2025), Qualifying Child of More Than One Person, Example 3, PDF page 15',
    input: {
      taxYear: 2025,
      otherClaimantsInventoryComplete: true,
      currentTaxpayer: {
        id: 'grandparent-return',
        qualifiesAsQualifyingChild: true,
        parentCount: 0,
        jointReturnOfBothParents: false,
        claimsChild: true,
        adjustedGrossIncomeDollars: 15_000,
        nightsWithChild: 365,
      },
      otherClaimants: [{
        id: 'adult-parent-return',
        qualifiesAsQualifyingChild: true,
        parentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: true,
        adjustedGrossIncomeDollars: 9_000,
        nightsWithChild: 365,
      }],
    },
    expected: {
      status: 'resolved',
      currentTaxpayerMayTreatChildAsQualifyingChild: false,
      winningClaimantId: 'adult-parent-return',
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-PUB501-2025-EX1-NONPARENT-HIGHER-AGI-001': 'fnv1a-32:68448e99',
  'PH1-GOLD-PUB501-2025-EX2-PARENT-HIGHER-AGI-002': 'fnv1a-32:3d6b72d5',
  'PH1-GOLD-PUB501-2025-EX3-PARENT-PRIORITY-003': 'fnv1a-32:cc0df6a6',
};

export const PHASE1_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1IndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
