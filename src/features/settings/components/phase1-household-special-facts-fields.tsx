'use client';

import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  createPhase1OtherClaimantDraft,
  createPhase1TemporaryAbsenceDraft,
  type Phase1HouseholdSpecialFactsDraft,
  type Section152eDraftField,
} from '@/features/settings/services/phase1-household-special-facts-adapter';

const selectClass = 'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';

const section152eFieldLabels = {
  separationBasis: 'Reported separation basis',
  'parent1.isBiologicalOrAdoptiveParent': 'Parent 1 is a biological/adoptive parent?',
  'parent1.adjustedGrossIncomeDollars': 'Parent 1 AGI (whole dollars)',
  'parent2.isBiologicalOrAdoptiveParent': 'Parent 2 is a biological/adoptive parent?',
  'parent2.adjustedGrossIncomeDollars': 'Parent 2 AGI (whole dollars)',
  currentTaxpayerParent: 'Which parent is the current taxpayer?',
  currentReturnIncludesBothParents: 'Does this return include both parents?',
  totalChildSupportDollars: 'Total child support ($)',
  supportProvidedByOneOrBothParentsDollars: 'Support provided by one or both parents ($)',
  multipleSupportAgreementApplies: 'Does a multiple-support agreement apply?',
  'custody.nightsWithParent1': 'Nights with parent 1',
  'custody.nightsWithParent2': 'Nights with parent 2',
  'custody.nightsInCustodyOfEitherParent': 'Nights in either parent’s custody',
  'custody.separationOccurredDuringTaxYear': 'Did separation occur during this tax year?',
  'custody.childLivedWithBothParentsBeforeSeparation': 'Did the child live with both parents before separation?',
  'custody.postSeparationPeriodNights': 'Nights in the post-separation period',
  'custody.postSeparationNightsWithParent1': 'Post-separation nights with parent 1',
  'custody.postSeparationNightsWithParent2': 'Post-separation nights with parent 2',
  'custody.temporaryAbsencesAllocated': 'Were temporary absences allocated to a parent?',
  'custody.nightWorkScheduleAffectsCustodialParent': 'Did a night-work schedule affect the custodial-parent count?',
  'custody.childEmancipatedDuringTaxYear': 'Was the child emancipated during this tax year?',
  'custody.nightsExcludeTimeAfterEmancipation': 'Do the reported nights exclude time after emancipation?',
  'release.method': 'Reported release method',
  'release.releaseTaxYears': 'Tax years listed on the release (comma-separated)',
  'release.releaseAllFutureYears': 'Does the release cover all future years?',
  'release.releaseSignedYear': 'Year signed',
  'release.releaseIdentifiesThisChild': 'Does the release identify this child?',
  'release.releaseContainsRequiredFormInformation': 'Does it contain the reported required form information?',
  'release.releaseOnlyPurposeIsClaimRelease': 'Is its only purpose the reported claim release?',
  'release.signedByCustodialParent': 'Was it signed by the custodial parent?',
  'release.releaseIsUnconditional': 'Is the release reported as unconditional?',
  'release.attachedToCurrentReturn': 'Is it attached to this return?',
  'release.decreeEffectiveYear': 'Decree or agreement effective year',
  'release.decreeStatesNoncustodialParentMayClaim': 'Does it state the noncustodial parent may claim?',
  'release.decreeStatesCustodialParentWillNotClaim': 'Does it state the custodial parent will not claim?',
  'release.decreePagesAndSignatureAttached': 'Are the reported decree pages and signature attached?',
  'release.decreeChangedAfter1984ToDisallowClaim': 'Was it changed after 1984 to disallow the claim?',
  'release.noncustodialParentSupportDollars': 'Noncustodial-parent support ($)',
  'release.revocationStatusReviewed': 'Was revocation status checked?',
  'release.revocationPresent': 'Is a revocation reported?',
  'release.revocationTaxYears': 'Tax years listed on the revocation (comma-separated)',
  'release.revocationNoticeYear': 'Year revocation notice was given or attempted',
  'release.revocationNoticeProvidedOrReasonablyAttempted': 'Was notice provided or reasonably attempted?',
} satisfies Record<Section152eDraftField, string>;

interface Phase1HouseholdSpecialFactsFieldsProps {
  draft: Phase1HouseholdSpecialFactsDraft;
  onChange: (draft: Phase1HouseholdSpecialFactsDraft) => void;
}

export function Phase1HouseholdSpecialFactsFields({ draft, onChange }: Phase1HouseholdSpecialFactsFieldsProps) {
  function updateSection152e(field: Section152eDraftField, value: string) {
    onChange({ ...draft, section152e: { ...draft.section152e, [field]: value } });
  }

  return (
    <div className="space-y-3">
      <details className="rounded-md border border-border/60 p-3">
        <summary className="cursor-pointer text-sm font-medium">Temporary-absence schedule</summary>
        <p className="mt-3 text-xs text-muted-foreground">
          Record each separate overnight period. Keep periods in date order and do not combine overlapping periods. These answers are reported facts only.
        </p>
        <div className="mt-3 space-y-3">
          {draft.temporaryAbsencePeriods.map((period, index) => (
            <div key={`absence-${index}`} className="rounded-md border border-border/60 p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h4 className="text-sm font-medium">Absence period {index + 1}</h4>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={index === 0} onClick={() => {
                    const rows = [...draft.temporaryAbsencePeriods];
                    [rows[index - 1], rows[index]] = [rows[index]!, rows[index - 1]!];
                    onChange({ ...draft, temporaryAbsencePeriods: rows });
                  }}>Move up</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => onChange({
                    ...draft,
                    temporaryAbsencePeriods: draft.temporaryAbsencePeriods.filter((_, rowIndex) => rowIndex !== index),
                  })}>Remove</Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <DraftInput label="First night away" type="date" value={period.firstNight} onChange={(value) => updateAbsence(index, 'firstNight', value)} />
                <DraftInput label="Last night away" type="date" value={period.lastNight} onChange={(value) => updateAbsence(index, 'lastNight', value)} />
                <DraftSelect label="Who was away?" value={period.absentPerson} onChange={(value) => updateAbsence(index, 'absentPerson', value)}>
                  <option value="">Not provided</option><option value="taxpayer">Taxpayer</option><option value="dependent">Household member</option><option value="both">Both</option>
                </DraftSelect>
                <DraftSelect label="Reported reason" value={period.reason} onChange={(value) => updateAbsence(index, 'reason', value)}>
                  <option value="">Not provided</option><option value="illness">Illness</option><option value="education">Education</option><option value="business">Business</option><option value="vacation">Vacation</option><option value="military_service">Military service</option><option value="juvenile_facility">Juvenile facility</option>
                </DraftSelect>
                <DraftTriState label="Was return expected?" value={period.returnExpected} onChange={(value) => updateAbsence(index, 'returnExpected', value)} />
                <DraftTriState label="Was the home maintained?" value={period.homeMaintained} onChange={(value) => updateAbsence(index, 'homeMaintained', value)} />
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" disabled={draft.temporaryAbsencePeriods.length >= 32} onClick={() => onChange({
            ...draft,
            temporaryAbsencePeriods: [...draft.temporaryAbsencePeriods, createPhase1TemporaryAbsenceDraft()],
          })}>Add absence period</Button>
        </div>
      </details>

      <details className="rounded-md border border-border/60 p-3">
        <summary className="cursor-pointer text-sm font-medium">Kidnapping dates and residency nights</summary>
        <p className="mt-3 text-xs text-muted-foreground">Enter reported dates and counts only. A death determination date is separate from a date of death and requires independent source review before it can affect the rule period.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <DraftInput label="Kidnapping date" type="date" value={draft.kidnappingDate} onChange={(value) => onChange({ ...draft, kidnappingDate: value })} />
          <DraftInput label="Child return date, if applicable" type="date" value={draft.kidnappingReturnDate} onChange={(value) => onChange({ ...draft, kidnappingReturnDate: value })} />
          <DraftInput label="Date child was determined dead, if applicable" type="date" value={draft.deathDeterminationDate} onChange={(value) => onChange({ ...draft, deathDeterminationDate: value })} />
          <DraftTriState label="Do law-enforcement authorities presume a non-family kidnapping?" value={draft.lawEnforcementPresumesNonFamilyKidnapping} onChange={(value) => onChange({ ...draft, lawEnforcementPresumesNonFamilyKidnapping: value })} />
          <DraftNumber label="Nights with taxpayer before kidnapping" max={366} value={draft.nightsWithTaxpayerBeforeKidnapping} onChange={(value) => onChange({ ...draft, nightsWithTaxpayerBeforeKidnapping: value })} />
          <DraftNumber label="Nights with taxpayer after return" max={366} value={draft.nightsWithTaxpayerAfterReturn} onChange={(value) => onChange({ ...draft, nightsWithTaxpayerAfterReturn: value })} />
        </div>
      </details>

      <details className="rounded-md border border-border/60 p-3">
        <summary className="cursor-pointer text-sm font-medium">Competing-claimant inventory</summary>
        <p className="mt-3 text-xs text-muted-foreground">Use one anonymous row per possible claimant. Do not enter another person’s name, SSN, or contact information here. Leave unknown answers blank.</p>
        <div className="mt-3 space-y-3">
          {draft.otherClaimants.map((claimant, index) => (
            <div key={claimant.claimantId || index} className="rounded-md border border-border/60 p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h4 className="text-sm font-medium">Possible claimant {index + 1}</h4>
                <Button type="button" variant="outline" size="sm" onClick={() => onChange({
                  ...draft,
                  otherClaimants: draft.otherClaimants.filter((_, rowIndex) => rowIndex !== index),
                })}>Remove</Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <DraftTriState label="Could this person meet the qualifying-child tests?" value={claimant.qualifiesAsQualifyingChild} onChange={(value) => updateClaimant(index, 'qualifiesAsQualifyingChild', value)} />
                <DraftSelect label="Biological/adoptive parent count" value={claimant.biologicalOrAdoptiveParentCount} onChange={(value) => updateClaimant(index, 'biologicalOrAdoptiveParentCount', value)}>
                  <option value="">Not provided</option><option value="0">0</option><option value="1">1</option><option value="2">2</option>
                </DraftSelect>
                <DraftTriState label="Did both parents file a joint return together?" value={claimant.jointReturnOfBothParents} onChange={(value) => updateClaimant(index, 'jointReturnOfBothParents', value)} />
                <DraftTriState label="Does this person claim the child?" value={claimant.claimsChild} onChange={(value) => updateClaimant(index, 'claimsChild', value)} />
                <DraftNumber label="Claimant AGI (whole dollars)" value={claimant.adjustedGrossIncomeDollars} onChange={(value) => updateClaimant(index, 'adjustedGrossIncomeDollars', value)} />
                <DraftNumber label="Nights this person lived with the child" max={366} value={claimant.nightsWithChild} onChange={(value) => updateClaimant(index, 'nightsWithChild', value)} />
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" disabled={draft.otherClaimants.length >= 16} onClick={() => onChange({
            ...draft,
            otherClaimants: [...draft.otherClaimants, { ...createPhase1OtherClaimantDraft(), claimantId: `claimant-${crypto.randomUUID()}` }],
          })}>Add possible claimant</Button>
        </div>
      </details>

      <details className="rounded-md border border-border/60 p-3">
        <summary className="cursor-pointer text-sm font-medium">IRC § 152(e) separated-parent facts</summary>
        <p className="mt-3 text-xs text-muted-foreground">All fields are self-reported. This does not review a decree, Form 8332, custody record, support evidence, revocation, or eligibility; unknown facts should remain blank.</p>
        <div className="mt-4 space-y-5">
          <div>
            <h4 className="mb-3 text-sm font-medium">Separation, parents, and support</h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <DraftSelect label={section152eFieldLabels.separationBasis} value={draft.section152e.separationBasis} onChange={(value) => updateSection152e('separationBasis', value)}>
                <option value="">Not provided</option><option value="divorce_or_separate_maintenance_decree">Divorce/separate-maintenance decree</option><option value="written_separation_agreement">Written separation agreement</option><option value="lived_apart_last_six_months">Parents lived apart last six months</option><option value="no_qualifying_separation">No qualifying separation reported</option>
              </DraftSelect>
              <DraftSelect label={section152eFieldLabels.currentTaxpayerParent} value={draft.section152e.currentTaxpayerParent} onChange={(value) => updateSection152e('currentTaxpayerParent', value)}>
                <option value="">Not provided</option><option value="parent_1">Parent 1</option><option value="parent_2">Parent 2</option>
              </DraftSelect>
              <Section152eBoolean field="currentReturnIncludesBothParents" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="multipleSupportAgreementApplies" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="parent1.isBiologicalOrAdoptiveParent" draft={draft} onChange={updateSection152e} />
              <Section152eNumber field="parent1.adjustedGrossIncomeDollars" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="parent2.isBiologicalOrAdoptiveParent" draft={draft} onChange={updateSection152e} />
              <Section152eNumber field="parent2.adjustedGrossIncomeDollars" draft={draft} onChange={updateSection152e} />
              <Section152eMoney field="totalChildSupportDollars" draft={draft} onChange={updateSection152e} />
              <Section152eMoney field="supportProvidedByOneOrBothParentsDollars" draft={draft} onChange={updateSection152e} />
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-medium">Custody and night counts</h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Section152eNumber field="custody.nightsWithParent1" draft={draft} max={366} onChange={updateSection152e} />
              <Section152eNumber field="custody.nightsWithParent2" draft={draft} max={366} onChange={updateSection152e} />
              <Section152eNumber field="custody.nightsInCustodyOfEitherParent" draft={draft} max={366} onChange={updateSection152e} />
              <Section152eBoolean field="custody.separationOccurredDuringTaxYear" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="custody.childLivedWithBothParentsBeforeSeparation" draft={draft} onChange={updateSection152e} />
              <Section152eNumber field="custody.postSeparationPeriodNights" draft={draft} max={366} onChange={updateSection152e} />
              <Section152eNumber field="custody.postSeparationNightsWithParent1" draft={draft} max={366} onChange={updateSection152e} />
              <Section152eNumber field="custody.postSeparationNightsWithParent2" draft={draft} max={366} onChange={updateSection152e} />
              <Section152eBoolean field="custody.temporaryAbsencesAllocated" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="custody.nightWorkScheduleAffectsCustodialParent" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="custody.childEmancipatedDuringTaxYear" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="custody.nightsExcludeTimeAfterEmancipation" draft={draft} onChange={updateSection152e} />
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-medium">Claim release and revocation facts</h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <DraftSelect label={section152eFieldLabels['release.method']} value={draft.section152e['release.method']} onChange={(value) => updateSection152e('release.method', value)}>
                <option value="">Not provided</option><option value="form_8332_or_similar_statement">Form 8332 or similar statement</option><option value="post_1984_pre_2009_decree">Post-1984/pre-2009 decree</option><option value="pre_1985_decree">Pre-1985 decree or agreement</option><option value="no_release">No release reported</option>
              </DraftSelect>
              <Section152eText field="release.releaseTaxYears" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.releaseAllFutureYears" draft={draft} onChange={updateSection152e} />
              <Section152eNumber field="release.releaseSignedYear" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.releaseIdentifiesThisChild" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.releaseContainsRequiredFormInformation" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.releaseOnlyPurposeIsClaimRelease" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.signedByCustodialParent" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.releaseIsUnconditional" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.attachedToCurrentReturn" draft={draft} onChange={updateSection152e} />
              <Section152eNumber field="release.decreeEffectiveYear" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.decreeStatesNoncustodialParentMayClaim" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.decreeStatesCustodialParentWillNotClaim" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.decreePagesAndSignatureAttached" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.decreeChangedAfter1984ToDisallowClaim" draft={draft} onChange={updateSection152e} />
              <Section152eMoney field="release.noncustodialParentSupportDollars" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.revocationStatusReviewed" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.revocationPresent" draft={draft} onChange={updateSection152e} />
              <Section152eText field="release.revocationTaxYears" draft={draft} onChange={updateSection152e} />
              <Section152eNumber field="release.revocationNoticeYear" draft={draft} onChange={updateSection152e} />
              <Section152eBoolean field="release.revocationNoticeProvidedOrReasonablyAttempted" draft={draft} onChange={updateSection152e} />
            </div>
          </div>
        </div>
      </details>

      <p className="text-xs text-muted-foreground">
        Saving these schedules only records reported facts. It does not review source documents, approve a dependent claim, or change calculation eligibility.
      </p>
    </div>
  );

  function updateAbsence(index: number, field: keyof Phase1HouseholdSpecialFactsDraft['temporaryAbsencePeriods'][number], value: string) {
    const rows = draft.temporaryAbsencePeriods.map((period, rowIndex) => rowIndex === index ? { ...period, [field]: value } : period);
    onChange({ ...draft, temporaryAbsencePeriods: rows });
  }

  function updateClaimant(index: number, field: keyof Phase1HouseholdSpecialFactsDraft['otherClaimants'][number], value: string) {
    const rows = draft.otherClaimants.map((claimant, rowIndex) => rowIndex === index ? { ...claimant, [field]: value } : claimant);
    onChange({ ...draft, otherClaimants: rows });
  }
}

function Section152eBoolean({ field, draft, onChange }: {
  field: Section152eDraftField;
  draft: Phase1HouseholdSpecialFactsDraft;
  onChange: (field: Section152eDraftField, value: string) => void;
}) {
  return <DraftTriState label={section152eFieldLabels[field]} value={draft.section152e[field]} onChange={(value) => onChange(field, value)} />;
}

function Section152eNumber({ field, draft, max, onChange }: {
  field: Section152eDraftField;
  draft: Phase1HouseholdSpecialFactsDraft;
  max?: number;
  onChange: (field: Section152eDraftField, value: string) => void;
}) {
  return <DraftNumber label={section152eFieldLabels[field]} value={draft.section152e[field]} max={max} onChange={(value) => onChange(field, value)} />;
}

function Section152eMoney({ field, draft, onChange }: {
  field: Section152eDraftField;
  draft: Phase1HouseholdSpecialFactsDraft;
  onChange: (field: Section152eDraftField, value: string) => void;
}) {
  return <DraftMoney label={section152eFieldLabels[field]} value={draft.section152e[field]} onChange={(value) => onChange(field, value)} />;
}

function Section152eText({ field, draft, onChange }: {
  field: Section152eDraftField;
  draft: Phase1HouseholdSpecialFactsDraft;
  onChange: (field: Section152eDraftField, value: string) => void;
}) {
  return <DraftInput label={section152eFieldLabels[field]} value={draft.section152e[field]} onChange={(value) => onChange(field, value)} placeholder="e.g. 2024, 2026" />;
}

function DraftInput({ label, value, onChange, type = 'text', placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
}) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></div>;
}

function DraftNumber({ label, value, onChange, max }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
}) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} type="number" inputMode="numeric" min={0} max={max} step={1} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}

function DraftMoney({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} type="number" min={0} step="0.01" value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}

function DraftSelect({ label, value, onChange, children }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><select id={id} className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>{children}</select></div>;
}

function DraftTriState({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <DraftSelect label={label} value={value} onChange={onChange}><option value="">Not provided</option><option value="yes">Yes</option><option value="no">No</option></DraftSelect>;
}
