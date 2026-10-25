import { describe, expect, it } from 'vitest';
import {
  assessQualifiedTipEligibility,
  qualifiedTipEligibilityRulePackage,
  type QualifiedTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';

const allCriteria: QualifiedTipEligibilityCriteria = {
  occupationOnIrsList: true,
  cashOrCashEquivalent: true,
  receivedFromCustomerOrTipSharing: true,
  voluntaryWithoutNonpaymentConsequence: true,
  notSubjectToNegotiation: true,
  customerOrPayorDeterminedAmount: true,
  serviceChargeRuleSatisfied: true,
  reportedOnPermittedStatementOrForm4137: true,
  notFromProhibitedService: true,
};

describe('Phase 2 qualified-tip eligibility review contract', () => {
  it('keeps 2024 explicitly outside the Section 224 deduction', () => {
    expect(qualifiedTipEligibilityRulePackage(2024)).toMatchObject({
      packageVersion: '2024-not-applicable-v1',
      status: 'not_applicable',
      calculationPermitted: false,
    });
    expect(assessQualifiedTipEligibility({ taxYear: 2024, occupationCode: '101', criteria: allCriteria })).toMatchObject({
      status: 'not_applicable',
      occupationCode: null,
      verifiedFactCount: 0,
    });
  });

  it('returns only a 2025 eligibility candidate after every criterion and a listed occupation code match', () => {
    expect(qualifiedTipEligibilityRulePackage(2025)).toMatchObject({
      packageVersion: '2025-section224-final-v1',
      status: 'supported_rules',
      specifiedServiceTreatment: 'notice_2025_69_transition_relief',
    });
    expect(assessQualifiedTipEligibility({ taxYear: 2025, occupationCode: '101', criteria: allCriteria })).toMatchObject({
      status: 'eligible_candidate',
      occupationCode: '101',
      calculationPermitted: false,
      verifiedFactCount: 0,
      unresolvedCriteria: [],
      failedCriteria: [],
    });
  });

  it('keeps uncertain source criteria in review and excludes a proven nonqualifying fact', () => {
    expect(assessQualifiedTipEligibility({
      taxYear: 2025,
      occupationCode: '101',
      criteria: { ...allCriteria, serviceChargeRuleSatisfied: null },
    })).toMatchObject({
      status: 'needs_review',
      unresolvedCriteria: ['serviceChargeRuleSatisfied'],
      calculationPermitted: false,
    });

    expect(assessQualifiedTipEligibility({
      taxYear: 2025,
      occupationCode: '101',
      criteria: { ...allCriteria, voluntaryWithoutNonpaymentConsequence: false },
    })).toMatchObject({
      status: 'ineligible',
      failedCriteria: ['voluntaryWithoutNonpaymentConsequence'],
      calculationPermitted: false,
    });
  });

  it('does not infer a listed occupation from an unresolved or invalid source mapping', () => {
    expect(assessQualifiedTipEligibility({ taxYear: 2025, occupationCode: null, criteria: allCriteria })).toMatchObject({
      status: 'needs_review',
      occupationCode: null,
      unresolvedCriteria: ['occupationOnIrsList'],
    });
    expect(assessQualifiedTipEligibility({ taxYear: 2025, occupationCode: '000', criteria: allCriteria })).toMatchObject({
      status: 'needs_review',
      occupationCode: null,
      unresolvedCriteria: ['occupationOnIrsList'],
    });
  });

  it('keeps a fully reviewed 2026 result as draft-only and unsupported years explicit', () => {
    expect(qualifiedTipEligibilityRulePackage(2026)).toMatchObject({
      packageVersion: '2026-section224-draft-v1',
      status: 'draft_only',
      calculationPermitted: false,
    });
    expect(assessQualifiedTipEligibility({ taxYear: 2026, occupationCode: '101', criteria: allCriteria })).toMatchObject({
      status: 'eligible_candidate',
      rulePackage: { status: 'draft_only' },
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(assessQualifiedTipEligibility({ taxYear: 2027, occupationCode: '101', criteria: allCriteria })).toMatchObject({
      status: 'unsupported_tax_year',
      rulePackage: null,
      calculationPermitted: false,
    });
  });
});
