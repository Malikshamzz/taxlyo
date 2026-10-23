import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { assessFederalReturnReadiness } from '@/engines/tax/accuracy/federal-return-readiness';
import { assessPhase6DependentFactsReadiness } from '@/engines/tax/accuracy/phase6-dependent-facts-readiness';
import { assessFederalW2AllocatedTipScope } from '@/engines/tax/accuracy/federal-w2-allocated-tip-scope';
import { assessPersistedPhase2Form8919Coverage } from '@/engines/tax/accuracy/phase2-form8919-coverage';
import { buildCanonicalFederalReturnFacts } from '@/engines/tax/accuracy/canonical-federal-return-facts';
import {
  adaptTaxIntelligenceProfileToFederalFamilyFacts,
  resolveFederalFamilyStatusFromProfile,
} from '@/engines/tax/accuracy/family-profile-adapter';
import type { FederalReturnReadiness } from '@/engines/tax/accuracy/federal-return-readiness';
import type { Database } from '@/types/database';
import type { TaxIntelligenceProfile } from '@/types/profile.types';
import { loadFullProfile } from '@/services/profile/profile.service';
import { adaptPersistedFederalInputFacts } from './persisted-federal-input-adapter';
import {
  loadPersistedPhase345FactSnapshot,
  type Phase345PersistedFactReview,
} from './persisted-phase345-review-service';
import {
  loadPersistedReturnSourceArtifacts,
} from './persisted-return-source-artifact-service';
import { loadPersistedPhase1IndependentReviewSummary } from './persisted-phase1-independent-review-service';
import { loadPersistedPhase1KidnappingStatusReviewFlags } from './persisted-phase1-kidnapping-status-review-service';
import { loadPersistedPhase2W2IndependentReviewSummary } from './persisted-phase2-w2-independent-review-service';
import { loadPersistedPhase2Form8919IndependentReviewSummary } from './persisted-phase2-form8919-independent-review-service';
import { loadPersistedPhase3ReceiptIndependentReviewSummary } from './persisted-phase3-receipts-independent-review-service';
import { loadPersistedPhase45IndependentReviewSummary } from './persisted-phase45-independent-review-service';
import { loadPersistedPhase6IndependentReviewSummary } from './persisted-phase6-source-review-service';
import { loadPersistedPhase6PtcAdjudicationReadiness } from './persisted-phase6-ptc-adjudication-service';
import { createAdminClient } from '@/services/supabase/admin';
import { reviewPersistedPhase3CogsWorkpaper } from './phase3-persisted-cogs-workpaper-adapter';
import {
  readPersistedRows,
  readPersistedRowsForValueChunks,
} from './persisted-row-pagination';

export interface PersistedFederalReturnReadinessSnapshot {
  readonly profile: TaxIntelligenceProfile;
  readonly phase345Review: Phase345PersistedFactReview;
  readonly readiness: FederalReturnReadiness;
}

/**
 * Loads the exact owner-scoped six-phase preflight used by both the API and
 * the active dashboard. It returns only readiness; source rows stay inside
 * this server-only service and no persisted value is promoted to calculation
 * input.
 */
export async function loadPersistedFederalReturnReadiness(
  supabase: SupabaseClient<Database>,
  ownerUserId: string,
  taxYear: number,
): Promise<PersistedFederalReturnReadinessSnapshot> {
  const profile = await loadFullProfile(supabase, ownerUserId, taxYear);
  const [w2Rows, phase345Snapshot, phase6Claims, sourceArtifactSnapshot, form8919Rows] = await Promise.all([
    readPersistedRows(
      supabase,
      'tax_w2_records',
      'id,tax_profile_id,income_source_id,employer_id,employment_relationship_id,recipient,reporting_status,corrects_w2_id,box1_federal_taxable_wages_cents,box2_federal_income_tax_withheld_cents,box3_social_security_wages_cents,box4_social_security_tax_withheld_cents,box5_medicare_wages_cents,box6_medicare_tax_withheld_cents,box7_social_security_tips_cents,box8_allocated_tips_cents,compensation_lines,supplemental_withholding_method,data_source,source_document_reference',
      [{ column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId }],
    ),
    loadPersistedPhase345FactSnapshot(supabase, profile.taxProfileId, taxYear),
    readPersistedRows(
      supabase,
      'tax_federal_credit_claim_inventory',
      'id,tax_profile_id,tax_year,claim_key,supersedes_id,credit_family,reported_facts,source_document_reference,fact_status',
      [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ],
    ),
    loadPersistedReturnSourceArtifacts(supabase, profile.taxProfileId, taxYear, ownerUserId),
    taxYear === 2025
      ? readPersistedRows(
        supabase,
        'tax_form_8919_recipient_facts',
        'id,tax_profile_id,tax_year,recipient,filing_status,employers,data_source',
        [{ column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId }],
      )
      : Promise.resolve([]),
  ]);

  const incomeSourceIds = [...new Set(w2Rows
    .map((row) => row.income_source_id)
    .filter((id): id is string => typeof id === 'string'))];
  const [w2IncomeSources, phase1IndependentSourceReview, phase2W2IndependentSourceReview, phase2Form8919IndependentSourceReview, phase3ReceiptIndependentSourceReview, phase45IndependentSourceReview, phase6SourceReviews] = await Promise.all([
    readPersistedRowsForValueChunks(
      supabase,
      'income_sources',
      'id,tax_profile_id,tax_year_earned,amount_cents,federal_tax_withheld_cents,currency,data_source',
      [
        { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
        { column: 'tax_year_earned', operator: 'eq', value: taxYear },
      ],
      'id',
      incomeSourceIds,
    ),
    loadPersistedPhase1IndependentReviewSummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear,
      ownerUserId,
      householdMemberCount: profile.household.members.length,
      sourceArtifacts: sourceArtifactSnapshot,
    }),
    loadPersistedPhase2W2IndependentReviewSummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear,
      ownerUserId,
      w2Records: w2Rows,
      sourceArtifacts: sourceArtifactSnapshot,
    }),
    loadPersistedPhase2Form8919IndependentReviewSummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear,
      ownerUserId,
      recipientFacts: form8919Rows,
      sourceArtifacts: sourceArtifactSnapshot,
    }),
    loadPersistedPhase3ReceiptIndependentReviewSummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear,
      ownerUserId,
      receiptRecords: phase345Snapshot.recordsByTable.tax_business_receipts,
      businesses: phase345Snapshot.recordsByTable.tax_businesses,
      sourceArtifacts: sourceArtifactSnapshot,
    }),
    loadPersistedPhase45IndependentReviewSummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear,
      ownerUserId,
      businesses: phase345Snapshot.recordsByTable.tax_businesses,
      recordsByTable: phase345Snapshot.recordsByTable,
      sourceArtifacts: sourceArtifactSnapshot,
    }),
    (async () => {
      const [phase6ReviewClaims, phase6ReviewSourceArtifacts] = await Promise.all([
        taxYear === 2025
          ? Promise.resolve(phase6Claims)
          : readPersistedRows(
            supabase,
            'tax_federal_credit_claim_inventory',
            'id,tax_profile_id,tax_year,claim_key,supersedes_id,credit_family,reported_facts,source_document_reference,fact_status',
            [
              { column: 'tax_profile_id', operator: 'eq', value: profile.taxProfileId },
              { column: 'tax_year', operator: 'eq', value: 2025 },
              { column: 'credit_family', operator: 'eq', value: 'premium_tax_credit' },
            ],
          ),
        taxYear === 2025
          ? Promise.resolve(sourceArtifactSnapshot)
          : loadPersistedReturnSourceArtifacts(supabase, profile.taxProfileId, 2025, ownerUserId),
      ]);

      const [phase6IndependentSourceReview, phase6CurrentYearSourceReview] = await Promise.all([
        loadPersistedPhase6IndependentReviewSummary({
          supabase,
          taxProfileId: profile.taxProfileId,
          taxYear: 2025,
          ownerUserId,
          claims: phase6ReviewClaims,
          sourceArtifacts: phase6ReviewSourceArtifacts,
        }),
        taxYear === 2025
          ? Promise.resolve(null)
          : loadPersistedPhase6IndependentReviewSummary({
            supabase,
            taxProfileId: profile.taxProfileId,
            taxYear,
            ownerUserId,
            claims: phase6Claims,
            sourceArtifacts: sourceArtifactSnapshot,
          }),
      ]);

      const phase6PtcAdjudicationReview = await loadPersistedPhase6PtcAdjudicationReadiness({
        admin: taxYear === 2025 && process.env.SUPABASE_SERVICE_ROLE_KEY
          ? createAdminClient()
          : null,
        owner: {
          id: profile.taxProfileId,
          user_id: ownerUserId,
          tax_year: taxYear,
        },
        claims: phase6ReviewClaims,
        artifacts: phase6ReviewSourceArtifacts,
        sourceReview: phase6IndependentSourceReview,
      });

      return {
        phase6IndependentSourceReview,
        phase6CurrentYearSourceReview: phase6CurrentYearSourceReview ?? phase6IndependentSourceReview,
        phase6PtcAdjudicationReview,
      };
    })(),
  ]);

  const phase6IndependentSourceReview = phase6SourceReviews.phase6IndependentSourceReview;
  const phase6CurrentYearSourceReview = phase6SourceReviews.phase6CurrentYearSourceReview;
  const phase6PtcAdjudicationReview = phase6SourceReviews.phase6PtcAdjudicationReview;

  const currentReceiptRecords = phase345Snapshot.recordsByTable.tax_business_receipts ?? [];
  const reportedCogsWorkpapers = currentReceiptRecords.filter((row) => row.cogs_workpaper_reported === true);
  let cogsArithmeticSummary: {
    readonly cogsArithmeticReviewStatus: 'loaded' | 'unavailable' | 'not_applicable' | 'unsupported';
    readonly cogsArithmeticInvocationCount: number | null;
    readonly cogsLine42CandidateCount: number | null;
    readonly cogsLine42MatchCount: number | null;
    readonly cogsLine42MismatchCount: number | null;
    readonly cogsArithmeticBlockedCount: number | null;
    readonly blockers: readonly string[];
  };
  if (taxYear !== 2025 && reportedCogsWorkpapers.length === 0) {
    cogsArithmeticSummary = {
      cogsArithmeticReviewStatus: 'not_applicable',
      cogsArithmeticInvocationCount: 0,
      cogsLine42CandidateCount: 0,
      cogsLine42MatchCount: 0,
      cogsLine42MismatchCount: 0,
      cogsArithmeticBlockedCount: 0,
      blockers: [],
    };
  } else if (taxYear !== 2025) {
    cogsArithmeticSummary = {
      cogsArithmeticReviewStatus: 'unsupported',
      cogsArithmeticInvocationCount: 0,
      cogsLine42CandidateCount: 0,
      cogsLine42MatchCount: 0,
      cogsLine42MismatchCount: 0,
      cogsArithmeticBlockedCount: reportedCogsWorkpapers.length,
      blockers: ['Persisted Schedule C Part III workpapers were found for a tax year without an implemented COGS worksheet; no amount is estimated.'],
    };
  } else if (phase345Snapshot.review.loadStatus !== 'loaded') {
    cogsArithmeticSummary = {
      cogsArithmeticReviewStatus: 'unavailable',
      cogsArithmeticInvocationCount: null,
      cogsLine42CandidateCount: null,
      cogsLine42MatchCount: null,
      cogsLine42MismatchCount: null,
      cogsArithmeticBlockedCount: null,
      blockers: ['Persisted Schedule C facts are unavailable; Part III arithmetic was not evaluated.'],
    };
  } else {
    const cogsReviews = reportedCogsWorkpapers.map((row) => reviewPersistedPhase3CogsWorkpaper({
      taxProfileId: profile.taxProfileId,
      taxYear,
      receiptRecordId: typeof row.id === 'string' ? row.id : '',
      receiptRecords: currentReceiptRecords,
      businessRecords: phase345Snapshot.recordsByTable.tax_businesses ?? [],
      currentFieldMatches: phase3ReceiptIndependentSourceReview.currentCogsSourceFieldMatches ?? [],
    }));
    const candidateCount = cogsReviews.filter((review) =>
      review.line42Reconciliation === 'match' || review.line42Reconciliation === 'mismatch').length;
    const matchCount = cogsReviews.filter((review) => review.line42Reconciliation === 'match').length;
    const mismatchCount = cogsReviews.filter((review) => review.line42Reconciliation === 'mismatch').length;
    cogsArithmeticSummary = {
      cogsArithmeticReviewStatus: 'loaded',
      cogsArithmeticInvocationCount: cogsReviews.filter((review) => review.arithmeticInvoked).length,
      cogsLine42CandidateCount: candidateCount,
      cogsLine42MatchCount: matchCount,
      cogsLine42MismatchCount: mismatchCount,
      cogsArithmeticBlockedCount: cogsReviews.length - candidateCount,
      blockers: [...new Set(cogsReviews.flatMap((review) => review.blockers))],
    };
  }
  const phase3ReceiptIndependentSourceReviewSummary = {
    ...phase3ReceiptIndependentSourceReview.summary,
    cogsArithmeticReviewStatus: cogsArithmeticSummary.cogsArithmeticReviewStatus,
    cogsArithmeticInvocationCount: cogsArithmeticSummary.cogsArithmeticInvocationCount,
    cogsLine42CandidateCount: cogsArithmeticSummary.cogsLine42CandidateCount,
    cogsLine42MatchCount: cogsArithmeticSummary.cogsLine42MatchCount,
    cogsLine42MismatchCount: cogsArithmeticSummary.cogsLine42MismatchCount,
    cogsArithmeticBlockedCount: cogsArithmeticSummary.cogsArithmeticBlockedCount,
    blockers: [...new Set([
      ...phase3ReceiptIndependentSourceReview.summary.blockers,
      ...cogsArithmeticSummary.blockers,
    ])],
  };

  const baselineFamilyFacts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
  const kidnappingStatusReviews = await loadPersistedPhase1KidnappingStatusReviewFlags({
    supabase,
    taxProfileId: profile.taxProfileId,
    taxYear,
    ownerUserId,
    facts: baselineFamilyFacts,
  }).catch(() => new Map());
  const family = resolveFederalFamilyStatusFromProfile(profile, null, kidnappingStatusReviews);
  const phase2Form8919Coverage = assessPersistedPhase2Form8919Coverage({
    taxYear,
    taxProfileId: profile.taxProfileId,
    filingStatus: family.resolution.status === 'resolved'
      ? family.resolution.filingStatus
      : undefined,
    loadStatus: 'loaded',
    rows: form8919Rows,
  });
  const w2AllocatedTipScope = assessFederalW2AllocatedTipScope(w2Rows.map((row) => ({
    box8AllocatedTipsCents: row.box8_allocated_tips_cents,
  })));
  const persistedProfileFacts = adaptPersistedFederalInputFacts(profile);
  const familyStatusResolved = family.resolution.status === 'resolved'
    && family.propagation.status === 'supported';
  const canonicalReturnFacts = buildCanonicalFederalReturnFacts({
    taxProfileId: profile.taxProfileId,
    taxYear,
    familyFacts: family.facts,
    familyResolution: {
      status: family.resolution.status,
      filingStatus: family.resolution.filingStatus,
      blockers: [...family.resolution.blockers, ...family.propagation.blockers],
    },
    persistedProfileFacts: persistedProfileFacts.facts,
    profileFactBlockers: persistedProfileFacts.dataQualityBlockers,
    w2Records: w2Rows,
    w2IncomeSources,
    phase345: {
      loadStatus: phase345Snapshot.review.loadStatus,
      recordsByTable: phase345Snapshot.recordsByTable,
    },
    phase6Claims,
    sourceArtifacts: sourceArtifactSnapshot,
    ownerUserId,
  });
  const readiness = assessFederalReturnReadiness({
    taxYear,
    familyStatusResolved,
    familyBlockers: [...family.resolution.blockers, ...family.propagation.blockers],
    w2RecordCount: w2Rows.length,
    w2AllocatedTipsBlockers: w2AllocatedTipScope.blockers,
    phase345Review: phase345Snapshot.review,
    phase1IndependentSourceReview: phase1IndependentSourceReview.summary,
    phase2W2IndependentSourceReview: phase2W2IndependentSourceReview.summary,
    phase2Form8919IndependentSourceReview: phase2Form8919IndependentSourceReview.summary,
    phase2Form8919Coverage,
    phase3ReceiptIndependentSourceReview: phase3ReceiptIndependentSourceReviewSummary,
    phase45IndependentSourceReview: phase45IndependentSourceReview.summary,
    phase6FactCount: phase6Claims.length,
    phase6IndependentSourceReview: phase6IndependentSourceReview.summary,
    phase6CurrentYearSourceReview: phase6CurrentYearSourceReview.summary,
    phase6DependentFactsReadiness: assessPhase6DependentFactsReadiness(family.facts, family.resolution),
    phase6PtcAdjudicationReview,
    canonicalFactBlockers: canonicalReturnFacts.blockers,
    sourceArtifactLoadStatus: sourceArtifactSnapshot.loadStatus,
    sourceArtifactCount: canonicalReturnFacts.diagnostics.linkedSourceArtifactCount,
  });

  return { profile, phase345Review: phase345Snapshot.review, readiness };
}
