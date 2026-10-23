'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Phase1HouseholdSpecialFactsFields } from '@/features/settings/components/phase1-household-special-facts-fields';
import { Phase1HouseholdSourceLinks } from '@/features/settings/components/phase1-household-source-links';
import {
  buildPhase1HouseholdSpecialFactsPayload,
  createPhase1HouseholdSpecialFactsDraft,
  type Phase1HouseholdSpecialFactsDraft,
} from '@/features/settings/services/phase1-household-special-facts-adapter';
import type {
  HouseholdMember,
  HouseholdRelationship,
  MaritalStatusAtYearEnd,
  TaxCitizenshipStatus,
  TaxIntelligenceProfile,
} from '@/types/profile.types';

type NullableBoolean = boolean | null;
type MemberForm = {
  relationship: string;
  firstName: string;
  middleName: string;
  lastName: string;
  suffix: string;
  dateOfBirth: string;
  dateOfDeath: string;
  taxCitizenshipStatus: string;
  taxIsBlind: string;
  wasAliveAtTaxYearEnd: string;
  ssnLast4: string;
  residencyNightsWithTaxpayer: string;
  fullTimeStudentMonths: string;
  grossIncomeDollars: string;
  isPermanentlyAndTotallyDisabled: string;
  totalSupportDollars: string;
  supportProvidedByTaxpayerDollars: string;
  supportProvidedByMemberDollars: string;
  filedJointReturn: string;
  jointReturnOnlyForRefund: string;
  isTaxpayerBiologicalOrAdoptiveParent: string;
  isSpouseBiologicalOrAdoptiveParent: string;
  isQualifyingChildOfAnotherTaxpayer: string;
  isDesignatedClaimantUnderMultipleSupportAgreement: string;
  relationshipValidUnderLocalLaw: string;
  qualifyingChildResidencyException: string;
  qualifyingChildPlacementType: string;
  qualifyingChildPlacementDate: string;
  residencyNightsWithTaxpayerSincePlacement: string;
  qualifyingChildRequiredHospitalStay: string;
  qualifyingChildHospitalFirstNight: string;
  qualifyingChildFirstNightHomeAfterHospital: string;
  qualifyingChildHospitalNightsWithTaxpayer: string;
  qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: string;
  qualifyingChildTiebreakerNightsWithTaxpayer: string;
  qualifyingChildOtherClaimantsInventoryComplete: string;
};

const relationshipOptions: readonly [HouseholdRelationship, string][] = [
  ['spouse', 'Spouse'], ['son', 'Son'], ['daughter', 'Daughter'],
  ['stepson', 'Stepson'], ['stepdaughter', 'Stepdaughter'], ['foster_child', 'Foster child'],
  ['sibling', 'Sibling'], ['parent', 'Parent'], ['grandparent', 'Grandparent'],
  ['grandchild', 'Grandchild'], ['niece', 'Niece'], ['nephew', 'Nephew'],
  ['uncle', 'Uncle'], ['aunt', 'Aunt'], ['other_relative', 'Other relative'],
  ['none_of_above', 'Not related in a listed way'],
];

const citizenshipOptions: readonly [TaxCitizenshipStatus, string][] = [
  ['us_citizen', 'U.S. citizen'], ['us_national', 'U.S. national'],
  ['resident_alien', 'Resident alien'], ['nonresident_alien', 'Nonresident alien'],
  ['unknown', 'Unknown'],
];

const maritalOptions: readonly [MaritalStatusAtYearEnd, string][] = [
  ['unmarried', 'Unmarried'], ['married', 'Married'], ['divorced', 'Divorced'],
  ['legally_separated', 'Legally separated'], ['widowed', 'Widowed'], ['unknown', 'Unknown'],
];

const residencyExceptionOptions = [
  ['none', 'No special residency exception reported'],
  ['adoption_or_foster_placement', 'Adoption or foster placement'],
  ['required_birth_hospital_stay', 'Required hospital stay following birth'],
  ['temporary_absence', 'Temporary absence'],
  ['kidnapping', 'Kidnapping'],
  ['divorced_or_separated_parents', 'Divorced or separated parents'],
] as const;

const citizenshipSelectClass = 'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';

function triStateValue(value: NullableBoolean | undefined): string {
  return value === true ? 'yes' : value === false ? 'no' : '';
}

function triStateData(value: string): NullableBoolean {
  return value === 'yes' ? true : value === 'no' ? false : null;
}

function numberValue(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function dollarsValue(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toFixed(2);
}

function parseInteger(value: string): number | null {
  if (!value.trim()) return null;
  if (!/^\d+$/.test(value.trim())) return Number.NaN;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

function parseDollarsToCents(value: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const match = /^(\d{1,14})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return Number.NaN;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || '0');
  return Number.isSafeInteger(cents) ? cents : Number.NaN;
}

function createMemberForm(member?: HouseholdMember): MemberForm {
  return {
    relationship: member?.relationship ?? '',
    firstName: member?.firstName ?? '',
    middleName: member?.middleName ?? '',
    lastName: member?.lastName ?? '',
    suffix: member?.suffix ?? '',
    dateOfBirth: member?.dateOfBirth ?? '',
    dateOfDeath: member?.dateOfDeath ?? '',
    taxCitizenshipStatus: member?.taxCitizenshipStatus ?? '',
    taxIsBlind: triStateValue(member?.taxIsBlind),
    wasAliveAtTaxYearEnd: triStateValue(member?.wasAliveAtTaxYearEnd),
    ssnLast4: member?.ssnLast4 ?? '',
    residencyNightsWithTaxpayer: numberValue(member?.residencyNightsWithTaxpayer),
    fullTimeStudentMonths: numberValue(member?.fullTimeStudentMonths),
    grossIncomeDollars: dollarsValue(member?.grossIncomeCents),
    isPermanentlyAndTotallyDisabled: triStateValue(member?.isPermanentlyAndTotallyDisabled),
    totalSupportDollars: dollarsValue(member?.totalSupportCents),
    supportProvidedByTaxpayerDollars: dollarsValue(member?.supportProvidedByTaxpayerCents),
    supportProvidedByMemberDollars: dollarsValue(member?.supportProvidedByMemberCents),
    filedJointReturn: triStateValue(member?.filedJointReturn),
    jointReturnOnlyForRefund: triStateValue(member?.jointReturnOnlyForRefund),
    isTaxpayerBiologicalOrAdoptiveParent: triStateValue(member?.isTaxpayerBiologicalOrAdoptiveParent),
    isSpouseBiologicalOrAdoptiveParent: triStateValue(member?.isSpouseBiologicalOrAdoptiveParent),
    isQualifyingChildOfAnotherTaxpayer: triStateValue(member?.isQualifyingChildOfAnotherTaxpayer),
    isDesignatedClaimantUnderMultipleSupportAgreement: triStateValue(member?.isDesignatedClaimantUnderMultipleSupportAgreement),
    relationshipValidUnderLocalLaw: triStateValue(member?.relationshipValidUnderLocalLaw),
    qualifyingChildResidencyException: member?.qualifyingChildResidencyException ?? '',
    qualifyingChildPlacementType: member?.qualifyingChildPlacementType ?? '',
    qualifyingChildPlacementDate: member?.qualifyingChildPlacementDate ?? '',
    residencyNightsWithTaxpayerSincePlacement: numberValue(member?.residencyNightsWithTaxpayerSincePlacement),
    qualifyingChildRequiredHospitalStay: triStateValue(member?.qualifyingChildRequiredHospitalStay),
    qualifyingChildHospitalFirstNight: member?.qualifyingChildHospitalFirstNight ?? '',
    qualifyingChildFirstNightHomeAfterHospital: member?.qualifyingChildFirstNightHomeAfterHospital ?? '',
    qualifyingChildHospitalNightsWithTaxpayer: numberValue(member?.qualifyingChildHospitalNightsWithTaxpayer),
    qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: triStateValue(member?.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization),
    qualifyingChildTiebreakerNightsWithTaxpayer: numberValue(member?.qualifyingChildTiebreakerNightsWithTaxpayer),
    qualifyingChildOtherClaimantsInventoryComplete: triStateValue(member?.qualifyingChildOtherClaimantsInventoryComplete),
  };
}

async function postTaxFacts(payload: Record<string, unknown>) {
  const response = await fetch('/api/profile/phase1-facts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof result?.error === 'string'
      ? result.error
      : typeof result?.error?.message === 'string'
        ? result.error.message
        : 'Unable to save tax facts. Please retry.';
    throw new Error(message);
  }
  if (result?.status !== 'reported_needs_review' || result?.verifiedFactCount !== 0) {
    throw new Error('The server returned an invalid review status for these taxpayer-reported facts.');
  }
  return result as { memberId?: string };
}

export function Phase1TaxFactsWorkspace({
  initialProfile,
  fallbackName,
}: {
  initialProfile: TaxIntelligenceProfile;
  fallbackName: { firstName: string; lastName: string };
}) {
  const [isSavingPersonal, setIsSavingPersonal] = useState(false);
  const [isSavingFiling, setIsSavingFiling] = useState(false);
  const [personalSaved, setPersonalSaved] = useState(false);
  const [filingSaved, setFilingSaved] = useState(false);
  const [members, setMembers] = useState(initialProfile.household.members);
  const personal = initialProfile.personal;
  const filing = initialProfile.filing;

  async function savePersonal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSavingPersonal(true);
    setPersonalSaved(false);
    const form = new FormData(event.currentTarget);
    try {
      await postTaxFacts({
        section: 'personal',
        taxYear: initialProfile.taxYear,
        data: {
          firstName: String(form.get('firstName') ?? '').trim(),
          middleName: String(form.get('middleName') ?? '').trim() || null,
          lastName: String(form.get('lastName') ?? '').trim(),
          suffix: String(form.get('suffix') ?? '') || null,
          dateOfBirth: String(form.get('dateOfBirth') ?? '') || null,
          ssnLast4: String(form.get('ssnLast4') ?? '') || null,
          itinLast4: String(form.get('itinLast4') ?? '') || null,
          taxCitizenshipStatus: String(form.get('taxCitizenshipStatus') ?? '') || null,
          taxIsBlind: triStateData(String(form.get('taxIsBlind') ?? '')),
          canBeClaimedAsDependent: triStateData(String(form.get('canBeClaimedAsDependent') ?? '')),
        },
      });
      setPersonalSaved(true);
      toast.success('Taxpayer facts saved as reported facts');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save taxpayer facts');
    } finally {
      setIsSavingPersonal(false);
    }
  }

  async function saveFiling(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSavingFiling(true);
    setFilingSaved(false);
    const form = new FormData(event.currentTarget);
    const taxpayerCosts = parseDollarsToCents(String(form.get('taxpayerPaidHomeCosts') ?? ''));
    const totalCosts = parseDollarsToCents(String(form.get('totalHomeCosts') ?? ''));
    if (Number.isNaN(taxpayerCosts) || Number.isNaN(totalCosts)) {
      toast.error('Enter household costs as non-negative dollar amounts with at most two decimal places.');
      setIsSavingFiling(false);
      return;
    }
    try {
      await postTaxFacts({
        section: 'filing',
        taxYear: initialProfile.taxYear,
        data: {
          maritalStatusAtYearEnd: String(form.get('maritalStatusAtYearEnd') ?? '') || null,
          spouseDeathDate: String(form.get('spouseDeathDate') ?? '') || null,
          remarriageDate: String(form.get('remarriageDate') ?? '') || null,
          filesJointReturn: triStateData(String(form.get('filesJointReturn') ?? '')),
          livedApartFromSpouseLastSixMonths: triStateData(String(form.get('livedApartFromSpouseLastSixMonths') ?? '')),
          spouseWasNonresidentAlien: triStateData(String(form.get('spouseWasNonresidentAlien') ?? '')),
          electedToTreatNonresidentSpouseAsResident: triStateData(String(form.get('electedToTreatNonresidentSpouseAsResident') ?? '')),
          spouseItemizesDeductions: triStateData(String(form.get('spouseItemizesDeductions') ?? '')),
          eligibleToFileJointInYearOfSpouseDeath: triStateData(String(form.get('eligibleToFileJointInYearOfSpouseDeath') ?? '')),
          taxpayerPaidHomeCostsCents: taxpayerCosts,
          totalHomeCostsCents: totalCosts,
        },
      });
      setFilingSaved(true);
      toast.success('Marital and household facts saved as reported facts');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save marital facts');
    } finally {
      setIsSavingFiling(false);
    }
  }

  async function saveMember(data: Record<string, unknown>, memberId?: string) {
    const result = await postTaxFacts({
      section: 'household',
      action: 'save',
      taxYear: initialProfile.taxYear,
      ...(memberId ? { memberId } : {}),
      data,
    });
    if (!result.memberId) throw new Error('The saved household member ID was not returned.');
    setMembers((current) => {
      const existingIndex = current.findIndex((member) => member.id === result.memberId);
      const saved = { ...data, id: result.memberId } as HouseholdMember;
      if (existingIndex >= 0) {
        return current.map((member, index) => index === existingIndex ? { ...member, ...saved } : member);
      }
      return [...current, saved];
    });
    toast.success('Household facts saved as reported facts');
    return result.memberId;
  }

  async function deleteMember(memberId: string) {
    await postTaxFacts({
      section: 'household',
      action: 'delete',
      taxYear: initialProfile.taxYear,
      memberId,
    });
    setMembers((current) => current.filter((member) => member.id !== memberId));
    toast.success('Household record removed');
  }

  return (
    <section className="space-y-6 rounded-xl border border-border bg-card p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Phase 1 · Tax-year facts</p>
        <h2 className="mt-1 text-xl font-semibold">Taxpayer and household facts · {initialProfile.taxYear}</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          These are taxpayer-reported facts for this tax year. They are saved separately from your permanent workspace profile.
          They are not identity-verified and do not establish dependent or filing-status eligibility. A separate family assessment may
          use reported facts for a review-only estimate; it does not produce a filing-ready return. Leave a field unanswered when unknown.
        </p>
      </div>

      <form onSubmit={savePersonal} className="space-y-5 rounded-lg border border-border/70 p-4">
        <SectionHeading title="Taxpayer identity" text="Only the last four digits are collected here. Full SSN/ITIN and identity verification are not part of this intake." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField label="First name" name="firstName" defaultValue={personal?.firstName ?? fallbackName.firstName} required maxLength={120} />
          <TextField label="Middle name" name="middleName" defaultValue={personal?.middleName ?? ''} maxLength={120} />
          <TextField label="Last name" name="lastName" defaultValue={personal?.lastName ?? fallbackName.lastName} required maxLength={120} />
          <SelectField label="Suffix" name="suffix" defaultValue={personal?.suffix ?? ''}>
            <option value="">None/not provided</option><option value="Jr">Jr</option><option value="Sr">Sr</option><option value="II">II</option><option value="III">III</option><option value="IV">IV</option>
          </SelectField>
          <TextField label="Date of birth" name="dateOfBirth" type="date" defaultValue={personal?.dateOfBirth ?? ''} />
          <TextField label="SSN last four digits" name="ssnLast4" inputMode="numeric" maxLength={4} defaultValue={personal?.ssnLast4 ?? ''} />
          <TextField label="ITIN last four digits" name="itinLast4" inputMode="numeric" maxLength={4} defaultValue={personal?.itinLast4 ?? ''} />
          <SelectField label="Tax-year citizenship status" name="taxCitizenshipStatus" defaultValue={personal?.taxCitizenshipStatus ?? ''}>
            <option value="">Not provided</option>
            {citizenshipOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <TriStateField label="Was the taxpayer legally blind for this tax year?" name="taxIsBlind" defaultValue={personal?.taxIsBlind} />
          <TriStateField label="Could another taxpayer claim the taxpayer as a dependent?" name="canBeClaimedAsDependent" defaultValue={personal?.canBeClaimedAsDependent} />
        </div>
        <p className="text-xs text-muted-foreground">
          Valid-TIN and valid-SSN remain unresolved. No identity-verification review workflow is connected here.
        </p>
        <SaveButton pending={isSavingPersonal} saved={personalSaved}>Save taxpayer facts</SaveButton>
      </form>

      <form onSubmit={saveFiling} className="space-y-5 rounded-lg border border-border/70 p-4">
        <SectionHeading title="Marital and household facts" text="Report facts at the end of the selected tax year. A filing status is not selected here; eligibility must be resolved from the facts." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Marital status at year-end" name="maritalStatusAtYearEnd" defaultValue={filing?.maritalStatusAtYearEnd ?? ''}>
            <option value="">Not provided</option>
            {maritalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <TextField label="Spouse date of death" name="spouseDeathDate" type="date" defaultValue={filing?.spouseDeathDate ?? ''} />
          <TextField label="Remarriage date" name="remarriageDate" type="date" defaultValue={filing?.remarriageDate ?? ''} />
          <TriStateField label="Did the taxpayer file a joint return?" name="filesJointReturn" defaultValue={filing?.filesJointReturn} />
          <TriStateField label="Did the taxpayer live apart from spouse for the last six months?" name="livedApartFromSpouseLastSixMonths" defaultValue={filing?.livedApartFromSpouseLastSixMonths} />
          <TriStateField label="Was the spouse a nonresident alien?" name="spouseWasNonresidentAlien" defaultValue={filing?.spouseWasNonresidentAlien} />
          <TriStateField label="Was a nonresident-spouse resident election made?" name="electedToTreatNonresidentSpouseAsResident" defaultValue={filing?.electedToTreatNonresidentSpouseAsResident} />
          <TriStateField label="Did the spouse itemize deductions?" name="spouseItemizesDeductions" defaultValue={filing?.spouseItemizesDeductions} />
          <TriStateField label="Was a joint return allowed in the spouse's year of death?" name="eligibleToFileJointInYearOfSpouseDeath" defaultValue={filing?.eligibleToFileJointInYearOfSpouseDeath} />
          <MoneyField label="Household costs paid by taxpayer" name="taxpayerPaidHomeCosts" defaultValue={filing?.taxpayerPaidHomeCostsCents} />
          <MoneyField label="Total household costs" name="totalHomeCosts" defaultValue={filing?.totalHomeCostsCents} />
        </div>
        <SaveButton pending={isSavingFiling} saved={filingSaved}>Save marital and household facts</SaveButton>
      </form>

      <div className="space-y-4 rounded-lg border border-border/70 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionHeading title="Household members" text="Each member is saved individually; editing one member never replaces or deletes the rest of the roster." />
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{members.length} saved</span>
        </div>
        <div className="space-y-4">
          {members.map((member) => (
            <HouseholdMemberEditor
              key={member.id}
              member={member}
              taxYear={initialProfile.taxYear}
              onSave={(data) => saveMember(data, member.id)}
              onDelete={() => deleteMember(member.id)}
            />
          ))}
          <HouseholdMemberEditor
            key={`new-${members.length}`}
            taxYear={initialProfile.taxYear}
            onSave={(data) => saveMember(data)}
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Special-case facts that are not entered here remain unknown. The qualifying-child, qualifying-relative, Head of Household,
        and surviving-spouse results remain subject to missing facts, source review, and the separate tax-year rule package.
      </p>
    </section>
  );
}

function HouseholdMemberEditor({
  member,
  taxYear,
  onSave,
  onDelete,
}: {
  member?: HouseholdMember;
  taxYear: number;
  onSave: (data: Record<string, unknown>) => Promise<string>;
  onDelete?: () => Promise<void>;
}) {
  const [form, setForm] = useState(() => createMemberForm(member));
  const [specialFactsDraft, setSpecialFactsDraft] = useState<Phase1HouseholdSpecialFactsDraft>(
    () => createPhase1HouseholdSpecialFactsDraft(member),
  );
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  function update<K extends keyof MemberForm>(field: K, value: MemberForm[K]) {
    setSaved(false);
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setSaved(false);
    const numeric = {
      residencyNightsWithTaxpayer: parseInteger(form.residencyNightsWithTaxpayer),
      fullTimeStudentMonths: parseInteger(form.fullTimeStudentMonths),
      grossIncomeCents: parseDollarsToCents(form.grossIncomeDollars),
      totalSupportCents: parseDollarsToCents(form.totalSupportDollars),
      supportProvidedByTaxpayerCents: parseDollarsToCents(form.supportProvidedByTaxpayerDollars),
      supportProvidedByMemberCents: parseDollarsToCents(form.supportProvidedByMemberDollars),
      residencyNightsWithTaxpayerSincePlacement: parseInteger(form.residencyNightsWithTaxpayerSincePlacement),
      qualifyingChildHospitalNightsWithTaxpayer: parseInteger(form.qualifyingChildHospitalNightsWithTaxpayer),
      qualifyingChildTiebreakerNightsWithTaxpayer: parseInteger(form.qualifyingChildTiebreakerNightsWithTaxpayer),
    };
    if (Object.values(numeric).some(Number.isNaN)) {
      toast.error('Use whole numbers for nights/months and dollar amounts with at most two decimal places.');
      setPending(false);
      return;
    }
    const specialFacts = buildPhase1HouseholdSpecialFactsPayload(specialFactsDraft);
    if (!specialFacts.ok) {
      toast.error(specialFacts.message);
      setPending(false);
      return;
    }
    const data: Record<string, unknown> = {
      relationship: form.relationship,
      firstName: form.firstName.trim(),
      middleName: form.middleName.trim() || null,
      lastName: form.lastName.trim(),
      suffix: form.suffix || null,
      dateOfBirth: form.dateOfBirth || null,
      dateOfDeath: form.dateOfDeath || null,
      taxCitizenshipStatus: form.taxCitizenshipStatus || null,
      taxIsBlind: triStateData(form.taxIsBlind),
      wasAliveAtTaxYearEnd: triStateData(form.wasAliveAtTaxYearEnd),
      ssnLast4: form.ssnLast4 || null,
      ...numeric,
      isPermanentlyAndTotallyDisabled: triStateData(form.isPermanentlyAndTotallyDisabled),
      filedJointReturn: triStateData(form.filedJointReturn),
      jointReturnOnlyForRefund: triStateData(form.jointReturnOnlyForRefund),
      isTaxpayerBiologicalOrAdoptiveParent: triStateData(form.isTaxpayerBiologicalOrAdoptiveParent),
      isSpouseBiologicalOrAdoptiveParent: triStateData(form.isSpouseBiologicalOrAdoptiveParent),
      isQualifyingChildOfAnotherTaxpayer: triStateData(form.isQualifyingChildOfAnotherTaxpayer),
      isDesignatedClaimantUnderMultipleSupportAgreement: triStateData(form.isDesignatedClaimantUnderMultipleSupportAgreement),
      relationshipValidUnderLocalLaw: triStateData(form.relationshipValidUnderLocalLaw),
      qualifyingChildResidencyException: form.qualifyingChildResidencyException || null,
      qualifyingChildPlacementType: form.qualifyingChildPlacementType || null,
      qualifyingChildPlacementDate: form.qualifyingChildPlacementDate || null,
      qualifyingChildRequiredHospitalStay: triStateData(form.qualifyingChildRequiredHospitalStay),
      qualifyingChildHospitalFirstNight: form.qualifyingChildHospitalFirstNight || null,
      qualifyingChildFirstNightHomeAfterHospital: form.qualifyingChildFirstNightHomeAfterHospital || null,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: triStateData(form.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization),
      qualifyingChildOtherClaimantsInventoryComplete: triStateData(form.qualifyingChildOtherClaimantsInventoryComplete),
      ...specialFacts.data,
    };
    try {
      await onSave(data);
      setSaved(true);
      if (!member) {
        setForm(createMemberForm());
        setSpecialFactsDraft(createPhase1HouseholdSpecialFactsDraft());
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save household facts');
    } finally {
      setPending(false);
    }
  }

  async function handleDelete() {
    if (!member || !onDelete) return;
    if (!window.confirm(`Remove ${member.firstName} ${member.lastName} from the ${taxYear} tax household?`)) return;
    setPending(true);
    try {
      await onDelete();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to remove this household member');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
    <form onSubmit={handleSave} className="space-y-4 rounded-md border border-border/60 bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">{member ? `${member.firstName} ${member.lastName}` : 'Add a household member'}</h3>
          <p className="text-xs text-muted-foreground">Tax year {taxYear}; taxpayer-reported values only</p>
        </div>
        {member && onDelete && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={handleDelete}>Remove member</Button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SelectField label="Relationship to taxpayer" name={`relationship-${member?.id ?? 'new'}`} value={form.relationship} onChange={(value) => update('relationship', value)} required>
          <option value="">Choose a relationship</option>
          {relationshipOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
        <InputField label="First name" value={form.firstName} onChange={(value) => update('firstName', value)} required maxLength={120} />
        <InputField label="Middle name" value={form.middleName} onChange={(value) => update('middleName', value)} maxLength={120} />
        <InputField label="Last name" value={form.lastName} onChange={(value) => update('lastName', value)} required maxLength={120} />
        <SelectField label="Suffix" name={`suffix-${member?.id ?? 'new'}`} value={form.suffix} onChange={(value) => update('suffix', value)}>
          <option value="">None/not provided</option><option>Jr</option><option>Sr</option><option>II</option><option>III</option><option>IV</option>
        </SelectField>
        <InputField label="Date of birth" type="date" value={form.dateOfBirth} onChange={(value) => update('dateOfBirth', value)} />
        <InputField label="Date of death, if applicable" type="date" value={form.dateOfDeath} onChange={(value) => update('dateOfDeath', value)} />
        <SelectField label="Tax-year citizenship status" name={`citizenship-${member?.id ?? 'new'}`} value={form.taxCitizenshipStatus} onChange={(value) => update('taxCitizenshipStatus', value)}>
          <option value="">Not provided</option>
          {citizenshipOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
        <TriStateInput label="Was this person alive at year-end?" value={form.wasAliveAtTaxYearEnd} onChange={(value) => update('wasAliveAtTaxYearEnd', value)} />
        <TriStateInput label="Was this person legally blind?" value={form.taxIsBlind} onChange={(value) => update('taxIsBlind', value)} />
        <InputField label="SSN last four digits" inputMode="numeric" maxLength={4} value={form.ssnLast4} onChange={(value) => update('ssnLast4', value)} />
      </div>

      <details className="rounded-md border border-border/60 p-3">
        <summary className="cursor-pointer text-sm font-medium">Residency, income, support, and relationship facts</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <NumberInputField label="Nights lived with taxpayer" value={form.residencyNightsWithTaxpayer} onChange={(value) => update('residencyNightsWithTaxpayer', value)} max={366} />
          <NumberInputField label="Full-time student months" value={form.fullTimeStudentMonths} onChange={(value) => update('fullTimeStudentMonths', value)} max={12} />
          <MoneyInputField label="Gross income" value={form.grossIncomeDollars} onChange={(value) => update('grossIncomeDollars', value)} />
          <TriStateInput label="Permanently and totally disabled?" value={form.isPermanentlyAndTotallyDisabled} onChange={(value) => update('isPermanentlyAndTotallyDisabled', value)} />
          <MoneyInputField label="Total support" value={form.totalSupportDollars} onChange={(value) => update('totalSupportDollars', value)} />
          <MoneyInputField label="Support paid by taxpayer" value={form.supportProvidedByTaxpayerDollars} onChange={(value) => update('supportProvidedByTaxpayerDollars', value)} />
          <MoneyInputField label="Support paid by household member" value={form.supportProvidedByMemberDollars} onChange={(value) => update('supportProvidedByMemberDollars', value)} />
          <TriStateInput label="Filed a joint return?" value={form.filedJointReturn} onChange={(value) => update('filedJointReturn', value)} />
          <TriStateInput label="Was the joint return only to claim a refund?" value={form.jointReturnOnlyForRefund} onChange={(value) => update('jointReturnOnlyForRefund', value)} />
          <TriStateInput label="Is taxpayer the biological/adoptive parent?" value={form.isTaxpayerBiologicalOrAdoptiveParent} onChange={(value) => update('isTaxpayerBiologicalOrAdoptiveParent', value)} />
          <TriStateInput label="Is spouse the biological/adoptive parent?" value={form.isSpouseBiologicalOrAdoptiveParent} onChange={(value) => update('isSpouseBiologicalOrAdoptiveParent', value)} />
          <TriStateInput label="Was the person a qualifying child of another taxpayer?" value={form.isQualifyingChildOfAnotherTaxpayer} onChange={(value) => update('isQualifyingChildOfAnotherTaxpayer', value)} />
          <TriStateInput label="Was this person designated under a multiple-support agreement?" value={form.isDesignatedClaimantUnderMultipleSupportAgreement} onChange={(value) => update('isDesignatedClaimantUnderMultipleSupportAgreement', value)} />
          <TriStateInput label="Was the relationship valid under local law?" value={form.relationshipValidUnderLocalLaw} onChange={(value) => update('relationshipValidUnderLocalLaw', value)} />
          <TriStateInput label="Is the other-claimant inventory complete?" value={form.qualifyingChildOtherClaimantsInventoryComplete} onChange={(value) => update('qualifyingChildOtherClaimantsInventoryComplete', value)} />
        </div>
      </details>

      <details className="rounded-md border border-border/60 p-3">
        <summary className="cursor-pointer text-sm font-medium">Birth, placement, and special residency facts</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Residency exception reported" name={`residency-exception-${member?.id ?? 'new'}`} value={form.qualifyingChildResidencyException} onChange={(value) => update('qualifyingChildResidencyException', value)}>
            <option value="">Not provided</option>
            {residencyExceptionOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <SelectField label="Placement type" name={`placement-type-${member?.id ?? 'new'}`} value={form.qualifyingChildPlacementType} onChange={(value) => update('qualifyingChildPlacementType', value)}>
            <option value="">Not provided</option><option value="lawful_adoption">Lawful adoption</option><option value="eligible_foster">Eligible foster placement</option>
          </SelectField>
          <InputField label="Placement date" type="date" value={form.qualifyingChildPlacementDate} onChange={(value) => update('qualifyingChildPlacementDate', value)} />
          <NumberInputField label="Nights since placement" value={form.residencyNightsWithTaxpayerSincePlacement} onChange={(value) => update('residencyNightsWithTaxpayerSincePlacement', value)} max={366} />
          <TriStateInput label="Required hospital stay following birth?" value={form.qualifyingChildRequiredHospitalStay} onChange={(value) => update('qualifyingChildRequiredHospitalStay', value)} />
          <InputField label="First hospital night" type="date" value={form.qualifyingChildHospitalFirstNight} onChange={(value) => update('qualifyingChildHospitalFirstNight', value)} />
          <InputField label="First night home after hospital" type="date" value={form.qualifyingChildFirstNightHomeAfterHospital} onChange={(value) => update('qualifyingChildFirstNightHomeAfterHospital', value)} />
          <NumberInputField label="Hospital nights with taxpayer" value={form.qualifyingChildHospitalNightsWithTaxpayer} onChange={(value) => update('qualifyingChildHospitalNightsWithTaxpayer', value)} max={366} />
          <TriStateInput label="Would the child have lived with taxpayer but for hospitalization?" value={form.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization} onChange={(value) => update('qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization', value)} />
          <NumberInputField label="Nights for qualifying-child tiebreaker" value={form.qualifyingChildTiebreakerNightsWithTaxpayer} onChange={(value) => update('qualifyingChildTiebreakerNightsWithTaxpayer', value)} max={366} />
        </div>
      </details>

      <Phase1HouseholdSpecialFactsFields
        draft={specialFactsDraft}
        onChange={(draft) => {
          setSaved(false);
          setSpecialFactsDraft(draft);
        }}
      />

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : member ? 'Save member facts' : 'Add household member'}</Button>
        {saved && <span className="text-sm text-muted-foreground">Saved · reported, not verified</span>}
      </div>
    </form>
    {member && <Phase1HouseholdSourceLinks memberId={member.id} taxYear={taxYear} />}
    </>
  );
}

function SectionHeading({ title, text }: { title: string; text: string }) {
  return <div><h3 className="font-medium">{title}</h3><p className="mt-1 text-sm text-muted-foreground">{text}</p></div>;
}

function TextField({
  label, name, type = 'text', defaultValue, required, maxLength, inputMode,
}: {
  label: string; name: string; type?: string; defaultValue?: string; required?: boolean; maxLength?: number; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
}) {
  return <div className="space-y-2"><Label htmlFor={name}>{label}</Label><Input id={name} name={name} type={type} defaultValue={defaultValue} required={required} maxLength={maxLength} inputMode={inputMode} /></div>;
}

function InputField({
  label, value, onChange, type = 'text', required, maxLength, inputMode,
}: {
  label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean; maxLength?: number; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
}) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} required={required} maxLength={maxLength} inputMode={inputMode} /></div>;
}

function SelectField({
  label, name, defaultValue, value, onChange, required, children,
}: {
  label: string; name: string; defaultValue?: string; value?: string; onChange?: (value: string) => void; required?: boolean; children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} defaultValue={onChange ? undefined : defaultValue} value={onChange ? value : undefined} onChange={onChange ? (event) => onChange(event.target.value) : undefined} required={required} className={citizenshipSelectClass}>
        {children}
      </select>
    </div>
  );
}

function TriStateField({ label, name, defaultValue }: { label: string; name: string; defaultValue?: NullableBoolean }) {
  return (
    <SelectField label={label} name={name} defaultValue={triStateValue(defaultValue)}>
      <option value="">Not provided</option><option value="yes">Yes</option><option value="no">No</option>
    </SelectField>
  );
}

function TriStateInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <SelectField label={label} name={`tri-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`} value={value} onChange={onChange}>
      <option value="">Not provided</option><option value="yes">Yes</option><option value="no">No</option>
    </SelectField>
  );
}

function NumberInputField({ label, value, onChange, max }: { label: string; value: string; onChange: (value: string) => void; max: number }) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} type="number" min={0} max={max} step={1} inputMode="numeric" value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}

function MoneyField({ label, name, defaultValue }: { label: string; name: string; defaultValue?: number | null }) {
  return <div className="space-y-2"><Label htmlFor={name}>{label} ($)</Label><Input id={name} name={name} type="number" min={0} step="0.01" defaultValue={defaultValue == null ? '' : (defaultValue / 100).toFixed(2)} /></div>;
}

function MoneyInputField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label} ($)</Label><Input id={id} type="number" min={0} step="0.01" value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}

function SaveButton({ pending, saved, children }: { pending: boolean; saved: boolean; children: React.ReactNode }) {
  return <div className="flex items-center gap-3"><Button type="submit" disabled={pending}>{pending ? 'Saving…' : children}</Button>{saved && <span className="text-sm text-muted-foreground">Saved · reported, not verified</span>}</div>;
}
