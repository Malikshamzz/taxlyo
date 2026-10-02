import { describe, expect, it } from 'vitest';
import {
  assessTaxCalculationSupport,
  assessTaxRulePackageRelease,
  type TaxRulePackageManifest,
} from '../src/engines/tax';

function approvedManifest(): TaxRulePackageManifest {
  return {
    id: 'federal.2026.example-rule',
    version: '2026.1.0',
    status: 'approved',
    jurisdiction: { country: 'US' },
    taxYear: 2026,
    effectiveStart: '2026-01-01',
    ruleIds: ['federal.2026.example-rule.calculation'],
    appliesWhen: ['filingStatus is single'],
    produces: ['form1040.line16'],
    dependencies: [],
    affectedWorksheets: ['worksheet.example.2026'],
    affectedForms: ['Form 1040'],
    authorities: [
      {
        id: 'irc.example',
        authorityType: 'us_code',
        title: 'Illustrative Internal Revenue Code authority',
        canonicalUrl: 'https://uscode.house.gov/',
        locator: '§ example',
        jurisdiction: { country: 'US' },
        retrievedAt: '2026-08-07',
        contentSha256: 'a'.repeat(64),
        sourceEvidenceStatus: 'verified_snapshot',
        immutableSnapshotRef: 'tax-authority-snapshots/2026/irc.example.html',
      },
    ],
    implementation: {
      module: '@/engines/tax/worksheets/example',
      exportName: 'calculateExampleWorksheet',
      calculationRevision: '2026.1.0',
      precisionPolicy: 'integer-cents-until-form-rounding',
    },
    testEvidence: {
      unitTests: ['tests/example-rule.test.ts'],
      officialExamples: ['irs-example.example.2026.1'],
      goldenScenarios: ['golden.example.single.2026.1'],
      crossYearTests: ['tests/example-rule-cross-year.test.ts'],
      worksheetTests: ['tests/example-worksheet.test.ts'],
    },
    authorId: 'author-1',
    approvals: [
      { role: 'tax_reviewer', actorId: 'tax-reviewer-1', approvedAt: '2026-08-07' },
      { role: 'engineering_reviewer', actorId: 'engineering-reviewer-1', approvedAt: '2026-08-07' },
      { role: 'release_approver', actorId: 'release-approver-1', approvedAt: '2026-08-07' },
    ],
  };
}

describe('TAOS rule-package release gate', () => {
  it('accepts a fully sourced, tested, and independently approved package', () => {
    const assessment = assessTaxRulePackageRelease(approvedManifest());

    expect(assessment).toEqual({
      decision: 'eligible',
      blockers: [],
      warnings: [],
    });
  });

  it('blocks a package that relies only on reference material', () => {
    const manifest = approvedManifest();
    manifest.authorities = [
      {
        ...manifest.authorities[0],
        authorityType: 'irs_faq_reference',
        referenceOnly: true,
      },
    ];

    const assessment = assessTaxRulePackageRelease(manifest);

    expect(assessment.decision).toBe('blocked');
    expect(assessment.blockers).toContain(
      'IRS FAQs and reference-only material cannot be the sole authority for an executable rule.',
    );
  });

  it('requires separate reviewers, evidence, and an immutable source locator', () => {
    const manifest = approvedManifest();
    manifest.authorities[0].locator = '';
    manifest.testEvidence.goldenScenarios = [];
    manifest.approvals[1].actorId = manifest.approvals[0].actorId;

    const assessment = assessTaxRulePackageRelease(manifest);

    expect(assessment.decision).toBe('blocked');
    expect(assessment.blockers).toContain('Authority irc.example requires a canonical URL and precise locator.');
    expect(assessment.blockers).toContain('Rule package requires at least one golden-scenario reference.');
    expect(assessment.blockers).toContain('Tax, engineering, and release approvals must be performed by distinct actors.');
  });

  it('does not let a retrievable URL and digest substitute for a retained source snapshot', () => {
    const manifest = approvedManifest();
    manifest.authorities[0].sourceEvidenceStatus = 'retrieved_unarchived';
    delete manifest.authorities[0].immutableSnapshotRef;

    const assessment = assessTaxRulePackageRelease(manifest);

    expect(assessment.decision).toBe('blocked');
    expect(assessment.blockers).toContain(
      'Authority irc.example requires a verified immutable source snapshot; current evidence is retrieved_unarchived.',
    );
  });

  it('requires state and worksheet evidence for a state worksheet package', () => {
    const manifest = approvedManifest();
    manifest.jurisdiction = { country: 'US', stateCode: 'CA' };
    manifest.testEvidence.stateTests = [];
    manifest.testEvidence.worksheetTests = [];

    const assessment = assessTaxRulePackageRelease(manifest);

    expect(assessment.decision).toBe('blocked');
    expect(assessment.blockers).toContain('A state rule package requires at least one state-test reference.');
    expect(assessment.blockers).toContain('A package with worksheets requires worksheet-test references.');
  });
});

describe('TAOS calculation support assessment', () => {
  it('does not report unsupported or incomplete evidence as supported', () => {
    expect(
      assessTaxCalculationSupport({
        scenarioCovered: false,
        materialFactsComplete: true,
        allAppliedRulesReleased: true,
        worksheetsComplete: true,
        formLinesReconciled: true,
        deterministicReplayPassed: true,
      }).band,
    ).toBe('unsupported');

    expect(
      assessTaxCalculationSupport({
        scenarioCovered: true,
        materialFactsComplete: false,
        allAppliedRulesReleased: true,
        worksheetsComplete: true,
        formLinesReconciled: true,
        deterministicReplayPassed: true,
      }).band,
    ).toBe('needs_review');
  });

  it('reports supported only with complete released and replayable evidence', () => {
    const assessment = assessTaxCalculationSupport({
      scenarioCovered: true,
      materialFactsComplete: true,
      allAppliedRulesReleased: true,
      worksheetsComplete: true,
      formLinesReconciled: true,
      deterministicReplayPassed: true,
    });

    expect(assessment).toEqual({ band: 'supported', reasons: [] });
  });
});
