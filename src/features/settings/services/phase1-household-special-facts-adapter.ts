import {
  qualifyingChildKidnappingFactsSchema,
  qualifyingChildOtherClaimantsSchema,
  qualifyingChildSection152eFactsSchema,
  qualifyingChildTemporaryAbsencePeriodsSchema,
} from '@/schemas/profile.schemas';
import type { HouseholdMember } from '@/types/profile.types';

export const SECTION_152E_FIELDS = [
  'separationBasis',
  'parent1.isBiologicalOrAdoptiveParent',
  'parent1.adjustedGrossIncomeDollars',
  'parent2.isBiologicalOrAdoptiveParent',
  'parent2.adjustedGrossIncomeDollars',
  'currentTaxpayerParent',
  'currentReturnIncludesBothParents',
  'totalChildSupportDollars',
  'supportProvidedByOneOrBothParentsDollars',
  'multipleSupportAgreementApplies',
  'custody.nightsWithParent1',
  'custody.nightsWithParent2',
  'custody.nightsInCustodyOfEitherParent',
  'custody.separationOccurredDuringTaxYear',
  'custody.childLivedWithBothParentsBeforeSeparation',
  'custody.postSeparationPeriodNights',
  'custody.postSeparationNightsWithParent1',
  'custody.postSeparationNightsWithParent2',
  'custody.temporaryAbsencesAllocated',
  'custody.nightWorkScheduleAffectsCustodialParent',
  'custody.childEmancipatedDuringTaxYear',
  'custody.nightsExcludeTimeAfterEmancipation',
  'release.method',
  'release.releaseTaxYears',
  'release.releaseAllFutureYears',
  'release.releaseSignedYear',
  'release.releaseIdentifiesThisChild',
  'release.releaseContainsRequiredFormInformation',
  'release.releaseOnlyPurposeIsClaimRelease',
  'release.signedByCustodialParent',
  'release.releaseIsUnconditional',
  'release.attachedToCurrentReturn',
  'release.decreeEffectiveYear',
  'release.decreeStatesNoncustodialParentMayClaim',
  'release.decreeStatesCustodialParentWillNotClaim',
  'release.decreePagesAndSignatureAttached',
  'release.decreeChangedAfter1984ToDisallowClaim',
  'release.noncustodialParentSupportDollars',
  'release.revocationStatusReviewed',
  'release.revocationPresent',
  'release.revocationTaxYears',
  'release.revocationNoticeYear',
  'release.revocationNoticeProvidedOrReasonablyAttempted',
] as const;

export type Section152eDraftField = typeof SECTION_152E_FIELDS[number];

export interface Phase1TemporaryAbsenceDraft {
  firstNight: string;
  lastNight: string;
  absentPerson: string;
  reason: string;
  returnExpected: string;
  homeMaintained: string;
}

export interface Phase1OtherClaimantDraft {
  claimantId: string;
  qualifiesAsQualifyingChild: string;
  biologicalOrAdoptiveParentCount: string;
  jointReturnOfBothParents: string;
  claimsChild: string;
  adjustedGrossIncomeDollars: string;
  nightsWithChild: string;
}

export type Phase1Section152eDraft = Record<Section152eDraftField, string>;

export interface Phase1HouseholdSpecialFactsDraft {
  temporaryAbsencePeriods: Phase1TemporaryAbsenceDraft[];
  kidnappingDate: string;
  kidnappingReturnDate: string;
  deathDeterminationDate: string;
  lawEnforcementPresumesNonFamilyKidnapping: string;
  nightsWithTaxpayerBeforeKidnapping: string;
  nightsWithTaxpayerAfterReturn: string;
  otherClaimants: Phase1OtherClaimantDraft[];
  section152e: Phase1Section152eDraft;
}

export interface Phase1HouseholdSpecialFactsPayload {
  qualifyingChildTemporaryAbsencePeriods: HouseholdMember['qualifyingChildTemporaryAbsencePeriods'];
  qualifyingChildKidnappingFacts: HouseholdMember['qualifyingChildKidnappingFacts'];
  qualifyingChildOtherClaimants: HouseholdMember['qualifyingChildOtherClaimants'];
  qualifyingChildSection152eFacts: HouseholdMember['qualifyingChildSection152eFacts'];
}

const blankSection152eDraft = (): Phase1Section152eDraft => Object.fromEntries(
  SECTION_152E_FIELDS.map((field) => [field, '']),
) as Phase1Section152eDraft;

export function createPhase1OtherClaimantDraft(): Phase1OtherClaimantDraft {
  return {
    claimantId: '',
    qualifiesAsQualifyingChild: '',
    biologicalOrAdoptiveParentCount: '',
    jointReturnOfBothParents: '',
    claimsChild: '',
    adjustedGrossIncomeDollars: '',
    nightsWithChild: '',
  };
}

export function createPhase1TemporaryAbsenceDraft(): Phase1TemporaryAbsenceDraft {
  return {
    firstNight: '',
    lastNight: '',
    absentPerson: '',
    reason: '',
    returnExpected: '',
    homeMaintained: '',
  };
}

export function createPhase1HouseholdSpecialFactsDraft(
  member?: HouseholdMember,
): Phase1HouseholdSpecialFactsDraft {
  const section152e = member?.qualifyingChildSection152eFacts;
  const release = section152e?.release;
  const custody = section152e?.custody;
  return {
    temporaryAbsencePeriods: (member?.qualifyingChildTemporaryAbsencePeriods ?? []).map((period) => ({
      firstNight: period.firstNight,
      lastNight: period.lastNight,
      absentPerson: period.absentPerson,
      reason: period.reason,
      returnExpected: triStateString(period.returnExpected),
      homeMaintained: triStateString(period.homeMaintained),
    })),
    kidnappingDate: member?.qualifyingChildKidnappingFacts?.kidnappingDate ?? '',
    kidnappingReturnDate: member?.qualifyingChildKidnappingFacts?.returnDate ?? '',
    deathDeterminationDate: member?.qualifyingChildKidnappingFacts?.deathDeterminationDate ?? '',
    lawEnforcementPresumesNonFamilyKidnapping: triStateString(
      member?.qualifyingChildKidnappingFacts?.lawEnforcementPresumesNonFamilyKidnapping,
    ),
    nightsWithTaxpayerBeforeKidnapping: stringValue(
      member?.qualifyingChildKidnappingFacts?.nightsWithTaxpayerBeforeKidnapping,
    ),
    nightsWithTaxpayerAfterReturn: stringValue(
      member?.qualifyingChildKidnappingFacts?.nightsWithTaxpayerAfterReturn,
    ),
    otherClaimants: (member?.qualifyingChildOtherClaimants ?? []).map((claimant) => ({
      claimantId: claimant.claimantId,
      qualifiesAsQualifyingChild: triStateString(claimant.qualifiesAsQualifyingChild),
      biologicalOrAdoptiveParentCount: stringValue(claimant.biologicalOrAdoptiveParentCount),
      jointReturnOfBothParents: triStateString(claimant.jointReturnOfBothParents),
      claimsChild: triStateString(claimant.claimsChild),
      adjustedGrossIncomeDollars: stringValue(claimant.adjustedGrossIncomeDollars),
      nightsWithChild: stringValue(claimant.nightsWithChild),
    })),
    section152e: {
      ...blankSection152eDraft(),
      'separationBasis': section152e?.separationBasis ?? '',
      'parent1.isBiologicalOrAdoptiveParent': triStateString(section152e?.parent1?.isBiologicalOrAdoptiveParent),
      'parent1.adjustedGrossIncomeDollars': stringValue(section152e?.parent1?.adjustedGrossIncomeDollars),
      'parent2.isBiologicalOrAdoptiveParent': triStateString(section152e?.parent2?.isBiologicalOrAdoptiveParent),
      'parent2.adjustedGrossIncomeDollars': stringValue(section152e?.parent2?.adjustedGrossIncomeDollars),
      'currentTaxpayerParent': section152e?.currentTaxpayerParent ?? '',
      'currentReturnIncludesBothParents': triStateString(section152e?.currentReturnIncludesBothParents),
      'totalChildSupportDollars': centsToDollars(section152e?.totalChildSupportCents),
      'supportProvidedByOneOrBothParentsDollars': centsToDollars(section152e?.supportProvidedByOneOrBothParentsCents),
      'multipleSupportAgreementApplies': triStateString(section152e?.multipleSupportAgreementApplies),
      'custody.nightsWithParent1': stringValue(custody?.nightsWithParent1),
      'custody.nightsWithParent2': stringValue(custody?.nightsWithParent2),
      'custody.nightsInCustodyOfEitherParent': stringValue(custody?.nightsInCustodyOfEitherParent),
      'custody.separationOccurredDuringTaxYear': triStateString(custody?.separationOccurredDuringTaxYear),
      'custody.childLivedWithBothParentsBeforeSeparation': triStateString(custody?.childLivedWithBothParentsBeforeSeparation),
      'custody.postSeparationPeriodNights': stringValue(custody?.postSeparationPeriodNights),
      'custody.postSeparationNightsWithParent1': stringValue(custody?.postSeparationNightsWithParent1),
      'custody.postSeparationNightsWithParent2': stringValue(custody?.postSeparationNightsWithParent2),
      'custody.temporaryAbsencesAllocated': triStateString(custody?.temporaryAbsencesAllocated),
      'custody.nightWorkScheduleAffectsCustodialParent': triStateString(custody?.nightWorkScheduleAffectsCustodialParent),
      'custody.childEmancipatedDuringTaxYear': triStateString(custody?.childEmancipatedDuringTaxYear),
      'custody.nightsExcludeTimeAfterEmancipation': triStateString(custody?.nightsExcludeTimeAfterEmancipation),
      'release.method': release?.method ?? '',
      'release.releaseTaxYears': (release?.releaseTaxYears ?? []).join(', '),
      'release.releaseAllFutureYears': triStateString(release?.releaseAllFutureYears),
      'release.releaseSignedYear': stringValue(release?.releaseSignedYear),
      'release.releaseIdentifiesThisChild': triStateString(release?.releaseIdentifiesThisChild),
      'release.releaseContainsRequiredFormInformation': triStateString(release?.releaseContainsRequiredFormInformation),
      'release.releaseOnlyPurposeIsClaimRelease': triStateString(release?.releaseOnlyPurposeIsClaimRelease),
      'release.signedByCustodialParent': triStateString(release?.signedByCustodialParent),
      'release.releaseIsUnconditional': triStateString(release?.releaseIsUnconditional),
      'release.attachedToCurrentReturn': triStateString(release?.attachedToCurrentReturn),
      'release.decreeEffectiveYear': stringValue(release?.decreeEffectiveYear),
      'release.decreeStatesNoncustodialParentMayClaim': triStateString(release?.decreeStatesNoncustodialParentMayClaim),
      'release.decreeStatesCustodialParentWillNotClaim': triStateString(release?.decreeStatesCustodialParentWillNotClaim),
      'release.decreePagesAndSignatureAttached': triStateString(release?.decreePagesAndSignatureAttached),
      'release.decreeChangedAfter1984ToDisallowClaim': triStateString(release?.decreeChangedAfter1984ToDisallowClaim),
      'release.noncustodialParentSupportDollars': centsToDollars(release?.noncustodialParentSupportCents),
      'release.revocationStatusReviewed': triStateString(release?.revocationStatusReviewed),
      'release.revocationPresent': triStateString(release?.revocationPresent),
      'release.revocationTaxYears': (release?.revocationTaxYears ?? []).join(', '),
      'release.revocationNoticeYear': stringValue(release?.revocationNoticeYear),
      'release.revocationNoticeProvidedOrReasonablyAttempted': triStateString(release?.revocationNoticeProvidedOrReasonablyAttempted),
    },
  };
}

export function buildPhase1HouseholdSpecialFactsPayload(
  draft: Phase1HouseholdSpecialFactsDraft,
): { ok: true; data: Phase1HouseholdSpecialFactsPayload } | { ok: false; message: string } {
  try {
    const temporaryAbsenceRows = draft.temporaryAbsencePeriods
      .filter((period) => Object.values(period).some((value) => value.trim() !== ''))
      .map((period) => ({
        firstNight: period.firstNight,
        lastNight: period.lastNight,
        absentPerson: period.absentPerson,
        reason: period.reason,
        returnExpected: triStateValue(period.returnExpected),
        homeMaintained: triStateValue(period.homeMaintained),
      }));
    const temporaryAbsenceParsed = qualifyingChildTemporaryAbsencePeriodsSchema.safeParse(temporaryAbsenceRows);
    if (!temporaryAbsenceParsed.success) return { ok: false, message: temporaryAbsenceParsed.error.issues[0]?.message ?? 'Check the temporary-absence periods.' };
    const temporaryAbsencePeriods = temporaryAbsenceParsed.data ?? [];

    const kidnappingRaw = {
      kidnappingDate: emptyToNull(draft.kidnappingDate),
      returnDate: emptyToNull(draft.kidnappingReturnDate),
      deathDeterminationDate: emptyToNull(draft.deathDeterminationDate),
      lawEnforcementPresumesNonFamilyKidnapping: triStateValue(draft.lawEnforcementPresumesNonFamilyKidnapping),
      nightsWithTaxpayerBeforeKidnapping: parseOptionalInteger(draft.nightsWithTaxpayerBeforeKidnapping, 'Pre-kidnapping nights'),
      nightsWithTaxpayerAfterReturn: parseOptionalInteger(draft.nightsWithTaxpayerAfterReturn, 'Post-return nights'),
    };
    const kidnappingParsed = qualifyingChildKidnappingFactsSchema.safeParse(kidnappingRaw);
    if (!kidnappingParsed.success) return { ok: false, message: kidnappingParsed.error.issues[0]?.message ?? 'Check the kidnapping facts.' };

    const claimantRows = draft.otherClaimants
      .filter((claimant) => Object.entries(claimant).some(([key, value]) => key !== 'claimantId' && value.trim() !== ''))
      .map((claimant) => ({
        claimantId: claimant.claimantId,
        qualifiesAsQualifyingChild: triStateValue(claimant.qualifiesAsQualifyingChild),
        biologicalOrAdoptiveParentCount: parseParentCount(claimant.biologicalOrAdoptiveParentCount),
        jointReturnOfBothParents: triStateValue(claimant.jointReturnOfBothParents),
        claimsChild: triStateValue(claimant.claimsChild),
        adjustedGrossIncomeDollars: parseOptionalInteger(claimant.adjustedGrossIncomeDollars, 'Other claimant AGI'),
        nightsWithChild: parseOptionalInteger(claimant.nightsWithChild, 'Other claimant nights'),
      }));
    const claimantsParsed = qualifyingChildOtherClaimantsSchema.safeParse(claimantRows);
    if (!claimantsParsed.success) return { ok: false, message: claimantsParsed.error.issues[0]?.message ?? 'Check the competing-claimant inventory.' };

    const section152eRaw = buildSection152eFacts(draft.section152e);
    const section152eParsed = qualifyingChildSection152eFactsSchema.safeParse(section152eRaw);
    if (!section152eParsed.success) return { ok: false, message: section152eParsed.error.issues[0]?.message ?? 'Check the divorced or separated parent facts.' };

    return {
      ok: true,
      data: {
        qualifyingChildTemporaryAbsencePeriods: temporaryAbsencePeriods.length ? temporaryAbsencePeriods : null,
        qualifyingChildKidnappingFacts: hasReportedValue(kidnappingRaw) ? kidnappingParsed.data : null,
        qualifyingChildOtherClaimants: claimantsParsed.data.length ? claimantsParsed.data : null,
        qualifyingChildSection152eFacts: hasReportedValue(section152eRaw) ? section152eParsed.data : null,
      },
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Check the special-case facts.' };
  }
}

function buildSection152eFacts(draft: Phase1Section152eDraft) {
  const years = (field: Section152eDraftField, label: string) => parseYearList(draft[field], label);
  const number = (field: Section152eDraftField, label: string) => parseOptionalInteger(draft[field], label);
  const bool = (field: Section152eDraftField) => triStateValue(draft[field]);
  const cents = (field: Section152eDraftField, label: string) => parseDollarsToCents(draft[field], label);
  const data = {
    separationBasis: emptyToUndefined(draft.separationBasis),
    parent1: {
      isBiologicalOrAdoptiveParent: bool('parent1.isBiologicalOrAdoptiveParent'),
      adjustedGrossIncomeDollars: number('parent1.adjustedGrossIncomeDollars', 'Parent 1 AGI'),
    },
    parent2: {
      isBiologicalOrAdoptiveParent: bool('parent2.isBiologicalOrAdoptiveParent'),
      adjustedGrossIncomeDollars: number('parent2.adjustedGrossIncomeDollars', 'Parent 2 AGI'),
    },
    currentTaxpayerParent: emptyToUndefined(draft.currentTaxpayerParent),
    currentReturnIncludesBothParents: bool('currentReturnIncludesBothParents'),
    totalChildSupportCents: cents('totalChildSupportDollars', 'Total child support'),
    supportProvidedByOneOrBothParentsCents: cents('supportProvidedByOneOrBothParentsDollars', 'Support provided by one or both parents'),
    multipleSupportAgreementApplies: bool('multipleSupportAgreementApplies'),
    custody: {
      nightsWithParent1: number('custody.nightsWithParent1', 'Parent 1 nights'),
      nightsWithParent2: number('custody.nightsWithParent2', 'Parent 2 nights'),
      nightsInCustodyOfEitherParent: number('custody.nightsInCustodyOfEitherParent', 'Nights in either parent\'s custody'),
      separationOccurredDuringTaxYear: bool('custody.separationOccurredDuringTaxYear'),
      childLivedWithBothParentsBeforeSeparation: bool('custody.childLivedWithBothParentsBeforeSeparation'),
      postSeparationPeriodNights: number('custody.postSeparationPeriodNights', 'Post-separation period nights'),
      postSeparationNightsWithParent1: number('custody.postSeparationNightsWithParent1', 'Post-separation parent 1 nights'),
      postSeparationNightsWithParent2: number('custody.postSeparationNightsWithParent2', 'Post-separation parent 2 nights'),
      temporaryAbsencesAllocated: bool('custody.temporaryAbsencesAllocated'),
      nightWorkScheduleAffectsCustodialParent: bool('custody.nightWorkScheduleAffectsCustodialParent'),
      childEmancipatedDuringTaxYear: bool('custody.childEmancipatedDuringTaxYear'),
      nightsExcludeTimeAfterEmancipation: bool('custody.nightsExcludeTimeAfterEmancipation'),
    },
    release: {
      method: emptyToUndefined(draft['release.method']),
      releaseTaxYears: years('release.releaseTaxYears', 'Release tax years'),
      releaseAllFutureYears: bool('release.releaseAllFutureYears'),
      releaseSignedYear: number('release.releaseSignedYear', 'Release signed year'),
      releaseIdentifiesThisChild: bool('release.releaseIdentifiesThisChild'),
      releaseContainsRequiredFormInformation: bool('release.releaseContainsRequiredFormInformation'),
      releaseOnlyPurposeIsClaimRelease: bool('release.releaseOnlyPurposeIsClaimRelease'),
      signedByCustodialParent: bool('release.signedByCustodialParent'),
      releaseIsUnconditional: bool('release.releaseIsUnconditional'),
      attachedToCurrentReturn: bool('release.attachedToCurrentReturn'),
      decreeEffectiveYear: number('release.decreeEffectiveYear', 'Decree effective year'),
      decreeStatesNoncustodialParentMayClaim: bool('release.decreeStatesNoncustodialParentMayClaim'),
      decreeStatesCustodialParentWillNotClaim: bool('release.decreeStatesCustodialParentWillNotClaim'),
      decreePagesAndSignatureAttached: bool('release.decreePagesAndSignatureAttached'),
      decreeChangedAfter1984ToDisallowClaim: bool('release.decreeChangedAfter1984ToDisallowClaim'),
      noncustodialParentSupportCents: cents('release.noncustodialParentSupportDollars', 'Noncustodial parent support'),
      revocationStatusReviewed: bool('release.revocationStatusReviewed'),
      revocationPresent: bool('release.revocationPresent'),
      revocationTaxYears: years('release.revocationTaxYears', 'Revocation tax years'),
      revocationNoticeYear: number('release.revocationNoticeYear', 'Revocation notice year'),
      revocationNoticeProvidedOrReasonablyAttempted: bool('release.revocationNoticeProvidedOrReasonablyAttempted'),
    },
  };
  return data;
}

function parseOptionalInteger(value: string, label: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  if (!/^\d+$/.test(normalized)) throw new Error(`${label} must be a non-negative whole number.`);
  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed)) throw new Error(`${label} is outside the supported numeric range.`);
  return parsed;
}

function parseParentCount(value: string): 0 | 1 | 2 | null {
  const parsed = parseOptionalInteger(value, 'Biological/adoptive parent count');
  if (parsed === null) return null;
  if (parsed !== 0 && parsed !== 1 && parsed !== 2) throw new Error('Parent count must be 0, 1, or 2.');
  return parsed;
}

function parseDollarsToCents(value: string, label: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const match = /^(\d{1,14})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) throw new Error(`${label} must be a non-negative dollar amount with up to two decimal places.`);
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(cents)) throw new Error(`${label} is outside the supported numeric range.`);
  return cents;
}

function parseYearList(value: string, label: string): number[] | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const parts = normalized.split(',').map((part) => part.trim());
  if (parts.some((part) => !/^\d{4}$/.test(part))) throw new Error(`${label} must be comma-separated four-digit tax years.`);
  const parsed = parts.map(Number);
  if (parsed.some((year) => year < 1900 || year > 9999)) throw new Error(`${label} includes a year outside the supported range.`);
  if (new Set(parsed).size !== parsed.length) throw new Error(`${label} cannot repeat a tax year.`);
  return parsed;
}

function triStateString(value: boolean | null | undefined): string {
  return value === true ? 'yes' : value === false ? 'no' : '';
}

function triStateValue(value: string): boolean | null {
  return value === 'yes' ? true : value === 'no' ? false : null;
}

function stringValue(value: string | number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function centsToDollars(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : (value / 100).toFixed(2);
}

function emptyToNull(value: string): string | null {
  return value.trim() ? value : null;
}

function emptyToUndefined(value: string): string | undefined {
  return value.trim() ? value : undefined;
}

function hasReportedValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.some(hasReportedValue);
  if (typeof value === 'object') return Object.values(value).some(hasReportedValue);
  return true;
}
