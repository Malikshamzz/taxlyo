"use client";

import { useMemo, useState, useTransition } from 'react';
import { updateProfile } from '../server/mutations';
import { useProfileStore } from '@/store/profileStore';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Check, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type {
  AssetType,
  BusinessEntityType,
  FilingStatus,
  HouseholdRelationship,
  IncomeType,
  ResidencyType,
  TaxClassification,
  TaxIntelligenceProfile,
} from '@/types/profile.types';

interface ProfileFormProps {
  initialProfile: {
    email: string;
    full_name: string | null;
    avatar_url: string | null;
    state?: string | null;
    business_type?: string | null;
    income_range?: string | null;
  };
  initialTaxProfile?: TaxIntelligenceProfile;
}

type EditablePersonal = {
  firstName: string;
  middleName: string;
  lastName: string;
  suffix: '' | 'Jr' | 'Sr' | 'II' | 'III' | 'IV';
  dateOfBirth: string;
  ssnLast4: string;
  phone: string;
  email: string;
  isBlind: boolean;
  isDisabled: boolean;
  isUsCitizen: boolean;
  isResidentAlien: boolean;
  hasItin: boolean;
  itinLast4: string;
};

type EditableFiling = {
  filingStatus: FilingStatus;
  efileConsent: boolean;
  priorYearAgi: string;
  priorYearPin: string;
  identityProtectionPin: string;
  directDepositRouting: string;
  directDepositAccount: string;
  directDepositType: '' | 'checking' | 'savings';
};

type EditableHouseholdMember = {
  id?: string;
  relationship: HouseholdRelationship;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  ssnLast4: string;
  isDependent: boolean;
  isDisabled: boolean;
  isStudent: boolean;
  monthsLivedInHome: string;
  grossIncome: string;
};

type EditableResidency = {
  id?: string;
  stateCode: string;
  locality: string;
  residencyType: ResidencyType;
  startDate: string;
  endDate: string;
  isDomicile: boolean;
  isPrimary: boolean;
  workedInState: boolean;
  allocationPercent: string;
};

type EditableIncome = {
  id?: string;
  incomeType: IncomeType;
  payerName: string;
  amount: string;
  federalWithheld: string;
  stateWithheld: string;
  stateCode: string;
  description: string;
  isRecurring: boolean;
  recurringFrequency: '' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual';
};

type EditableBusiness = {
  id?: string;
  businessName: string;
  entityType: BusinessEntityType;
  taxClassification: TaxClassification;
  industry: string;
  occupation: string;
  stateOfFormation: string;
  usesHomeOffice: boolean;
  hasEmployees: boolean;
  has1099Contractors: boolean;
};

type EditableAsset = {
  id?: string;
  assetType: AssetType;
  description: string;
  acquisitionDate: string;
  acquisitionCost: string;
  currentValue: string;
  stateCode: string;
  vehicleYear: string;
  vehicleMake: string;
  vehicleModel: string;
  businessUsePercentage: string;
  isDepreciable: boolean;
};

const STATE_OPTIONS = [
  { code: '', name: 'Select a state' },
  { code: 'AL', name: 'Alabama' },
  { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' },
  { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' },
  { code: 'DE', name: 'Delaware' },
  { code: 'DC', name: 'District of Columbia' },
  { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' },
  { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' },
  { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' },
  { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' },
  { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' },
  { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' },
  { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' },
  { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' },
  { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' },
  { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' },
  { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' },
  { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' },
  { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' },
  { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' },
  { code: 'WY', name: 'Wyoming' },
] as const;

const BUSINESS_TYPES = [
  { id: 'sole_proprietorship', label: 'Sole Proprietorship' },
  { id: 'llc', label: 'LLC' },
  { id: 's_corp', label: 'S Corporation' },
  { id: 'c_corp', label: 'C Corporation' },
  { id: 'partnership', label: 'Partnership' },
  { id: 'other', label: 'Other / W-2 Only' },
] as const;

const TAX_CLASSIFICATIONS = [
  { id: 'sole_proprietorship', label: 'Sole Proprietorship' },
  { id: 'disregarded_entity', label: 'Disregarded Entity' },
  { id: 'partnership', label: 'Partnership' },
  { id: 's_corp', label: 'S Corporation' },
  { id: 'c_corp', label: 'C Corporation' },
  { id: 'other', label: 'Other' },
] as const;

const FILING_STATUSES = [
  { id: 'single', label: 'Single' },
  { id: 'married_jointly', label: 'Married Filing Jointly' },
  { id: 'married_separately', label: 'Married Filing Separately' },
  { id: 'head_of_household', label: 'Head of Household' },
  { id: 'qualifying_surviving_spouse', label: 'Qualifying Surviving Spouse' },
] as const;

const INCOME_TYPES = [
  { id: 'w2', label: 'W-2 wages' },
  { id: '1099_nec', label: '1099-NEC' },
  { id: '1099_k', label: '1099-K' },
  { id: '1099_misc', label: '1099-MISC' },
  { id: 'self_employment', label: 'Self-employment' },
  { id: 'rental', label: 'Rental income' },
  { id: 'dividends_ordinary', label: 'Dividends' },
  { id: 'interest', label: 'Interest' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'stock_gains', label: 'Stock gains' },
  { id: 'foreign_income', label: 'Foreign income' },
  { id: 'retirement_distribution', label: 'Retirement distribution' },
  { id: 'other', label: 'Other' },
] as const;

const ASSET_TYPES = [
  { id: 'primary_home', label: 'Primary home' },
  { id: 'second_home', label: 'Second home' },
  { id: 'rental_property', label: 'Rental property' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'land', label: 'Land' },
  { id: 'other', label: 'Other' },
] as const;

const INCOME_RANGES = [
  { id: 'under_50k', label: 'Under $50,000' },
  { id: '50k_100k', label: '$50,000 - $100,000' },
  { id: '100k_250k', label: '$100,000 - $250,000' },
  { id: '250k_500k', label: '$250,000 - $500,000' },
  { id: 'over_500k', label: 'Over $500,000' },
] as const;

const inputClass =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
const checkboxClass = 'h-4 w-4 rounded border-input bg-background text-primary focus:ring-primary';

function normalizeStateCode(value?: string | null) {
  if (!value) return '';
  const upper = value.toUpperCase();
  if (STATE_OPTIONS.some((state) => state.code === upper)) return upper;
  return STATE_OPTIONS.find((state) => state.name === value)?.code ?? '';
}

function splitName(value?: string | null) {
  const parts = (value || '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] ?? '',
    lastName: parts.slice(1).join(' '),
  };
}

function emptyToNull(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function centsToInput(value: number | null | undefined) {
  if (value === null || value === undefined) return '';
  return String(Number((value / 100).toFixed(2)));
}

function inputToCents(value: string) {
  const amount = Number.parseFloat(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function inputToNullableCents(value: string) {
  return value.trim() ? inputToCents(value) : null;
}

function inputToNullableNumber(value: string) {
  const amount = Number.parseFloat(value);
  return Number.isFinite(amount) ? amount : null;
}

function getDefaultPersonal(initialProfile: ProfileFormProps['initialProfile'], profile?: TaxIntelligenceProfile): EditablePersonal {
  const fallbackName = splitName(initialProfile.full_name);
  const personal = profile?.personal;

  return {
    firstName: personal?.firstName ?? fallbackName.firstName,
    middleName: personal?.middleName ?? '',
    lastName: personal?.lastName ?? fallbackName.lastName,
    suffix: personal?.suffix ?? '',
    dateOfBirth: personal?.dateOfBirth ?? '',
    ssnLast4: personal?.ssnLast4 ?? '',
    phone: personal?.phone ?? '',
    email: personal?.email ?? initialProfile.email,
    isBlind: personal?.isBlind ?? false,
    isDisabled: personal?.isDisabled ?? false,
    isUsCitizen: personal?.isUsCitizen ?? true,
    isResidentAlien: personal?.isResidentAlien ?? false,
    hasItin: personal?.hasItin ?? false,
    itinLast4: personal?.itinLast4 ?? '',
  };
}

function getDefaultFiling(profile?: TaxIntelligenceProfile): EditableFiling {
  const filing = profile?.filing;

  return {
    filingStatus: filing?.filingStatus ?? 'single',
    efileConsent: filing?.efileConsent ?? true,
    priorYearAgi: centsToInput(filing?.priorYearAgiCents),
    priorYearPin: filing?.priorYearPin ?? '',
    identityProtectionPin: filing?.identityProtectionPin ?? '',
    directDepositRouting: filing?.directDepositRouting ?? '',
    directDepositAccount: filing?.directDepositAccount ?? '',
    directDepositType: filing?.directDepositType ?? '',
  };
}

function getDefaultResidency(initialProfile: ProfileFormProps['initialProfile'], profile?: TaxIntelligenceProfile): EditableResidency[] {
  const periods = profile?.stateResidency.periods ?? [];
  if (periods.length > 0) {
    return periods.map((period) => ({
      id: period.id,
      stateCode: normalizeStateCode(period.stateCode),
      locality: period.locality ?? '',
      residencyType: period.residencyType,
      startDate: period.startDate ?? `${profile?.taxYear ?? 2026}-01-01`,
      endDate: period.endDate ?? '',
      isDomicile: period.isDomicile,
      isPrimary: period.isPrimary,
      workedInState: period.workedInState,
      allocationPercent: String(Math.round((period.allocationPercent ?? 1) * 100)),
    }));
  }

  return [{
    stateCode: normalizeStateCode(initialProfile.state) || 'TX',
    locality: '',
    residencyType: 'resident',
    startDate: `${profile?.taxYear ?? 2026}-01-01`,
    endDate: '',
    isDomicile: true,
    isPrimary: true,
    workedInState: true,
    allocationPercent: '100',
  }];
}

function getDefaultIncome(profile?: TaxIntelligenceProfile): EditableIncome[] {
  return (profile?.income.sources ?? []).map((source) => ({
    id: source.id,
    incomeType: source.incomeType,
    payerName: source.payerName ?? '',
    amount: centsToInput(source.amountCents),
    federalWithheld: centsToInput(source.federalTaxWithheldCents),
    stateWithheld: centsToInput(source.stateTaxWithheldCents),
    stateCode: normalizeStateCode(source.stateCode),
    description: source.description ?? '',
    isRecurring: source.isRecurring,
    recurringFrequency: source.recurringFrequency ?? '',
  }));
}

function getDefaultBusiness(initialProfile: ProfileFormProps['initialProfile'], profile?: TaxIntelligenceProfile): EditableBusiness[] {
  const businesses = profile?.business.businesses ?? [];
  if (businesses.length > 0) {
    return businesses.map((business) => ({
      id: business.id,
      businessName: business.businessName ?? '',
      entityType: business.entityType,
      taxClassification: business.taxClassification,
      industry: business.industry ?? '',
      occupation: business.occupation ?? '',
      stateOfFormation: normalizeStateCode(business.stateOfFormation),
      usesHomeOffice: business.usesHomeOffice,
      hasEmployees: business.hasEmployees,
      has1099Contractors: business.has1099Contractors,
    }));
  }

  const entityType = (initialProfile.business_type || 'sole_proprietorship') as BusinessEntityType;
  return [{
    businessName: '',
    entityType,
    taxClassification: entityType === 'llc' ? 'disregarded_entity' : entityType === 'other' ? 'other' : entityType,
    industry: '',
    occupation: '',
    stateOfFormation: normalizeStateCode(initialProfile.state),
    usesHomeOffice: false,
    hasEmployees: false,
    has1099Contractors: false,
  }];
}

function getDefaultAssets(profile?: TaxIntelligenceProfile): EditableAsset[] {
  return (profile?.assets.assets ?? []).map((asset) => ({
    id: asset.id,
    assetType: asset.assetType,
    description: asset.description ?? '',
    acquisitionDate: asset.acquisitionDate ?? '',
    acquisitionCost: centsToInput(asset.acquisitionCostCents),
    currentValue: centsToInput(asset.currentValueCents),
    stateCode: normalizeStateCode(asset.stateCode),
    vehicleYear: asset.vehicleYear ? String(asset.vehicleYear) : '',
    vehicleMake: asset.vehicleMake ?? '',
    vehicleModel: asset.vehicleModel ?? '',
    businessUsePercentage: asset.businessUsePercentage ? String(asset.businessUsePercentage) : '',
    isDepreciable: asset.isDepreciable,
  }));
}

export function ProfileForm({ initialProfile, initialTaxProfile }: ProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);
  const [fullName, setFullName] = useState(initialProfile.full_name || '');
  const [state, setState] = useState(normalizeStateCode(initialProfile.state));
  const [businessType, setBusinessType] = useState(initialProfile.business_type || '');
  const [incomeRange, setIncomeRange] = useState(initialProfile.income_range || '');
  const [personal, setPersonal] = useState(() => getDefaultPersonal(initialProfile, initialTaxProfile));
  const [filing, setFiling] = useState(() => getDefaultFiling(initialTaxProfile));
  const [household, setHousehold] = useState<EditableHouseholdMember[]>(() =>
    (initialTaxProfile?.household.members ?? []).map((member) => ({
      id: member.id,
      relationship: member.relationship,
      firstName: member.firstName ?? '',
      lastName: member.lastName ?? '',
      dateOfBirth: member.dateOfBirth ?? '',
      ssnLast4: member.ssnLast4 ?? '',
      isDependent: member.isDependent,
      isDisabled: member.isDisabled,
      isStudent: member.isStudent,
      monthsLivedInHome: member.monthsLivedInHome ? String(member.monthsLivedInHome) : '',
      grossIncome: centsToInput(member.grossIncomeCents),
    }))
  );
  const [residencies, setResidencies] = useState(() => getDefaultResidency(initialProfile, initialTaxProfile));
  const [incomeSources, setIncomeSources] = useState(() => getDefaultIncome(initialTaxProfile));
  const [businesses, setBusinesses] = useState(() => getDefaultBusiness(initialProfile, initialTaxProfile));
  const [assets, setAssets] = useState(() => getDefaultAssets(initialTaxProfile));
  const router = useRouter();

  const taxYear = initialTaxProfile?.taxYear ?? 2026;
  const readinessSummary = useMemo(() => {
    if (!initialTaxProfile) return null;
    return {
      completeness: initialTaxProfile.completeness.overallScore,
      confidence: initialTaxProfile.confidence.overallScore,
      readiness: initialTaxProfile.readiness.overallScore,
      missing: initialTaxProfile.completeness.missingRequiredFields.slice(0, 4),
    };
  }, [initialTaxProfile]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(false);

    startTransition(async () => {
      try {
        const formData = new FormData();
        const profilePayload = buildProfilePayload();

        formData.append('full_name', fullName);
        formData.append('avatar_url', initialProfile.avatar_url || '');
        formData.append('state', state);
        formData.append('business_type', businessType);
        formData.append('income_range', incomeRange);
        formData.append('household_metadata', JSON.stringify(household));
        formData.append('tax_profile_payload', JSON.stringify(profilePayload));

        await updateProfile(formData);
        setSuccess(true);
        toast.success('Profile updated successfully');
        const { loadProfile } = useProfileStore.getState();
        loadProfile().catch(() => {});
        router.refresh();
        setTimeout(() => setSuccess(false), 3000);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to update profile');
      }
    });
  };

  const buildProfilePayload = () => ({
    taxYear,
    personal: {
      firstName: personal.firstName,
      middleName: emptyToNull(personal.middleName),
      lastName: personal.lastName,
      suffix: personal.suffix || null,
      dateOfBirth: emptyToNull(personal.dateOfBirth),
      ssnLast4: emptyToNull(personal.ssnLast4),
      phone: emptyToNull(personal.phone),
      email: emptyToNull(personal.email),
      isBlind: personal.isBlind,
      isDisabled: personal.isDisabled,
      isUsCitizen: personal.isUsCitizen,
      isResidentAlien: personal.isResidentAlien,
      hasItin: personal.hasItin,
      itinLast4: emptyToNull(personal.itinLast4),
      metadata: { updatedFrom: 'settings_profile' },
    },
    filing: {
      filingStatus: filing.filingStatus,
      efileConsent: filing.efileConsent,
      priorYearAgiCents: inputToNullableCents(filing.priorYearAgi),
      priorYearPin: emptyToNull(filing.priorYearPin),
      identityProtectionPin: emptyToNull(filing.identityProtectionPin),
      directDepositRouting: emptyToNull(filing.directDepositRouting),
      directDepositAccount: emptyToNull(filing.directDepositAccount),
      directDepositType: filing.directDepositType || null,
      metadata: { updatedFrom: 'settings_profile' },
    },
    household: {
      members: household
        .filter((member) => member.firstName.trim() || member.lastName.trim())
        .map((member, index) => ({
          id: member.id,
          relationship: member.relationship,
          firstName: member.firstName,
          middleName: null,
          lastName: member.lastName,
          suffix: null,
          dateOfBirth: emptyToNull(member.dateOfBirth),
          ssnLast4: emptyToNull(member.ssnLast4),
          isDependent: member.isDependent,
          isQualifyingChild: member.isDependent && member.relationship !== 'parent',
          isQualifyingRelative: member.isDependent && member.relationship === 'parent',
          isDisabled: member.isDisabled,
          isBlind: false,
          isStudent: member.isStudent,
          monthsLivedInHome: inputToNullableNumber(member.monthsLivedInHome),
          grossIncomeCents: inputToNullableCents(member.grossIncome),
          livesWithTaxpayer: true,
          citizenship: 'us_citizen',
          sortOrder: index,
          metadata: { updatedFrom: 'settings_profile' },
        })),
    },
    state_residency: {
      periods: residencies
        .filter((period) => period.stateCode)
        .map((period, index) => ({
          id: period.id,
          stateCode: period.stateCode,
          locality: emptyToNull(period.locality),
          residencyType: period.residencyType,
          startDate: period.startDate || `${taxYear}-01-01`,
          endDate: emptyToNull(period.endDate),
          isDomicile: period.isDomicile,
          isPrimary: period.isPrimary || index === 0,
          workedInState: period.workedInState,
          incomeEarnedInStateCents: null,
          hasLocalIncomeTax: false,
          localTaxJurisdiction: null,
          hasReciprocityAgreement: false,
          reciprocityWithState: null,
          allocationPercent: Math.min(1, Math.max(0, (inputToNullableNumber(period.allocationPercent) ?? 100) / 100)),
          sortOrder: index,
          metadata: { updatedFrom: 'settings_profile' },
        })),
    },
    income: {
      sources: incomeSources
        .filter((source) => source.amount.trim() || source.payerName.trim() || source.description.trim())
        .map((source, index) => ({
          id: source.id,
          businessProfileId: null,
          incomeType: source.incomeType,
          payerName: emptyToNull(source.payerName),
          amountCents: inputToCents(source.amount),
          federalTaxWithheldCents: inputToCents(source.federalWithheld),
          stateTaxWithheldCents: inputToCents(source.stateWithheld),
          currency: 'USD',
          stateCode: emptyToNull(source.stateCode),
          locality: null,
          isRecurring: source.isRecurring,
          recurringFrequency: source.recurringFrequency || null,
          taxYearEarned: taxYear,
          description: emptyToNull(source.description),
          dataSource: 'user_entered',
          confidenceScore: 0.85,
          sortOrder: index,
          metadata: { updatedFrom: 'settings_profile' },
        })),
    },
    business: {
      businesses: businesses
        .filter((business) => business.businessName.trim() || business.industry.trim() || business.occupation.trim())
        .map((business, index) => ({
          id: business.id,
          businessEntityId: null,
          businessName: emptyToNull(business.businessName),
          entityType: business.entityType,
          taxClassification: business.taxClassification,
          industry: emptyToNull(business.industry),
          occupation: emptyToNull(business.occupation),
          naicsCode: null,
          businessActivity: emptyToNull(business.industry),
          isCreator: false,
          isAgency: false,
          isRealtor: false,
          isTrucker: false,
          isFarmer: false,
          isFisherman: false,
          isAirbnbHost: false,
          einLast4: null,
          stateOfFormation: emptyToNull(business.stateOfFormation),
          startDate: null,
          endDate: null,
          usesHomeOffice: business.usesHomeOffice,
          homeOfficeSqft: null,
          homeTotalSqft: null,
          accountingMethod: 'cash',
          hasEmployees: business.hasEmployees,
          has1099Contractors: business.has1099Contractors,
          sortOrder: index,
          metadata: { updatedFrom: 'settings_profile' },
        })),
    },
    assets: {
      assets: assets
        .filter((asset) => asset.description.trim())
        .map((asset, index) => ({
          id: asset.id,
          assetType: asset.assetType,
          description: asset.description,
          acquisitionDate: emptyToNull(asset.acquisitionDate),
          acquisitionCostCents: inputToNullableCents(asset.acquisitionCost),
          currentValueCents: inputToNullableCents(asset.currentValue),
          addressLine1: null,
          addressLine2: null,
          city: null,
          stateCode: emptyToNull(asset.stateCode),
          zipCode: null,
          vehicleYear: inputToNullableNumber(asset.vehicleYear),
          vehicleMake: emptyToNull(asset.vehicleMake),
          vehicleModel: emptyToNull(asset.vehicleModel),
          businessUsePercentage: inputToNullableNumber(asset.businessUsePercentage),
          totalMilesDriven: null,
          businessMilesDriven: null,
          isDepreciable: asset.isDepreciable,
          depreciationMethod: asset.isDepreciable ? 'macrs' : null,
          usefulLifeYears: null,
          accumulatedDepreciationCents: null,
          sortOrder: index,
          metadata: { updatedFrom: 'settings_profile' },
        })),
    },
  });

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      {readinessSummary && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Metric label="Completeness" value={`${readinessSummary.completeness}%`} />
          <Metric label="Confidence" value={`${readinessSummary.confidence}%`} />
          <Metric label="Readiness" value={`${readinessSummary.readiness}%`} />
        </div>
      )}

      <Section title="Account Identity" description="Keep the public account row aligned with the tax profile modules.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Email Address" htmlFor="email">
            <Input id="email" type="email" value={initialProfile.email} disabled className="bg-muted text-muted-foreground cursor-not-allowed" />
          </Field>
          <Field label="Display Name" htmlFor="full_name">
            <Input id="full_name" type="text" placeholder="John Doe" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </Field>
          <Field label="Primary State" htmlFor="state">
            <select id="state" value={state} onChange={(e) => setState(e.target.value)} className={inputClass}>
              {STATE_OPTIONS.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
            </select>
          </Field>
          <Field label="Business Structure" htmlFor="business_type">
            <select id="business_type" value={businessType} onChange={(e) => setBusinessType(e.target.value)} className={inputClass}>
              <option value="">Select structure</option>
              {BUSINESS_TYPES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </Field>
          <Field label="Estimated Income" htmlFor="income_range">
            <select id="income_range" value={incomeRange} onChange={(e) => setIncomeRange(e.target.value)} className={inputClass}>
              <option value="">Select range</option>
              {INCOME_RANGES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </Field>
        </div>
      </Section>

      <Section title="Personal and Filing Details" description="These are the same core taxpayer fields required during onboarding.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="First Name" htmlFor="firstName">
            <Input id="firstName" value={personal.firstName} onChange={(e) => setPersonal({ ...personal, firstName: e.target.value })} required />
          </Field>
          <Field label="Middle Name" htmlFor="middleName">
            <Input id="middleName" value={personal.middleName} onChange={(e) => setPersonal({ ...personal, middleName: e.target.value })} />
          </Field>
          <Field label="Last Name" htmlFor="lastName">
            <Input id="lastName" value={personal.lastName} onChange={(e) => setPersonal({ ...personal, lastName: e.target.value })} required />
          </Field>
          <Field label="Date of Birth" htmlFor="dateOfBirth">
            <Input id="dateOfBirth" type="date" value={personal.dateOfBirth} onChange={(e) => setPersonal({ ...personal, dateOfBirth: e.target.value })} />
          </Field>
          <Field label="SSN Last 4" htmlFor="ssnLast4">
            <Input id="ssnLast4" inputMode="numeric" maxLength={4} value={personal.ssnLast4} onChange={(e) => setPersonal({ ...personal, ssnLast4: e.target.value })} />
          </Field>
          <Field label="Phone" htmlFor="phone">
            <Input id="phone" value={personal.phone} onChange={(e) => setPersonal({ ...personal, phone: e.target.value })} />
          </Field>
          <Field label="Taxpayer Email" htmlFor="taxpayerEmail">
            <Input id="taxpayerEmail" type="email" value={personal.email} onChange={(e) => setPersonal({ ...personal, email: e.target.value })} />
          </Field>
          <Field label="Filing Status" htmlFor="filingStatus">
            <select id="filingStatus" value={filing.filingStatus} onChange={(e) => setFiling({ ...filing, filingStatus: e.target.value as FilingStatus })} className={inputClass}>
              {FILING_STATUSES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </Field>
          <Field label="Prior Year AGI" htmlFor="priorYearAgi">
            <Input id="priorYearAgi" type="number" min="0" step="0.01" value={filing.priorYearAgi} onChange={(e) => setFiling({ ...filing, priorYearAgi: e.target.value })} />
          </Field>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Checkbox label="US citizen" checked={personal.isUsCitizen} onChange={(value) => setPersonal({ ...personal, isUsCitizen: value })} />
          <Checkbox label="Resident alien" checked={personal.isResidentAlien} onChange={(value) => setPersonal({ ...personal, isResidentAlien: value })} />
          <Checkbox label="E-file consent" checked={filing.efileConsent} onChange={(value) => setFiling({ ...filing, efileConsent: value })} />
        </div>
      </Section>

      <CollectionSection
        title="State Residency"
        description="Add every state that can create filing, allocation, or residency rules."
        actionLabel="Add state period"
        onAdd={() => setResidencies([...residencies, {
          stateCode: state || 'TX',
          locality: '',
          residencyType: 'resident',
          startDate: `${taxYear}-01-01`,
          endDate: '',
          isDomicile: false,
          isPrimary: residencies.length === 0,
          workedInState: true,
          allocationPercent: '100',
        }])}
      >
        {residencies.map((period, index) => (
          <div key={period.id ?? index} className="rounded-lg border border-border/70 p-4">
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">Residency period {index + 1}</p>
              {residencies.length > 1 && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setResidencies(residencies.filter((_, i) => i !== index))} aria-label="Remove residency period">
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
            <div className="grid gap-4 md:grid-cols-4">
              <Field label="State" htmlFor={`residency-state-${index}`}>
                <select id={`residency-state-${index}`} value={period.stateCode} onChange={(e) => updateResidency(index, { stateCode: e.target.value })} className={inputClass}>
                  {STATE_OPTIONS.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
                </select>
              </Field>
              <Field label="Type" htmlFor={`residency-type-${index}`}>
                <select id={`residency-type-${index}`} value={period.residencyType} onChange={(e) => updateResidency(index, { residencyType: e.target.value as ResidencyType })} className={inputClass}>
                  <option value="resident">Resident</option>
                  <option value="part_year_resident">Part-year resident</option>
                  <option value="nonresident">Nonresident</option>
                </select>
              </Field>
              <Field label="Start" htmlFor={`residency-start-${index}`}>
                <Input id={`residency-start-${index}`} type="date" value={period.startDate} onChange={(e) => updateResidency(index, { startDate: e.target.value })} />
              </Field>
              <Field label="Allocation %" htmlFor={`residency-allocation-${index}`}>
                <Input id={`residency-allocation-${index}`} type="number" min="0" max="100" value={period.allocationPercent} onChange={(e) => updateResidency(index, { allocationPercent: e.target.value })} />
              </Field>
            </div>
          </div>
        ))}
      </CollectionSection>

      <CollectionSection
        title="Income Sources"
        description="Income entered here powers scenario detection, deductions, reports, and simulations."
        actionLabel="Add income"
        onAdd={() => setIncomeSources([...incomeSources, {
          incomeType: '1099_nec',
          payerName: '',
          amount: '',
          federalWithheld: '',
          stateWithheld: '',
          stateCode: state,
          description: '',
          isRecurring: false,
          recurringFrequency: '',
        }])}
      >
        {incomeSources.map((source, index) => (
          <div key={source.id ?? index} className="rounded-lg border border-border/70 p-4">
            <RowHeader title={`Income source ${index + 1}`} onRemove={() => setIncomeSources(incomeSources.filter((_, i) => i !== index))} />
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Type" htmlFor={`income-type-${index}`}>
                <select id={`income-type-${index}`} value={source.incomeType} onChange={(e) => updateIncome(index, { incomeType: e.target.value as IncomeType })} className={inputClass}>
                  {INCOME_TYPES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </Field>
              <Field label="Payer" htmlFor={`income-payer-${index}`}>
                <Input id={`income-payer-${index}`} value={source.payerName} onChange={(e) => updateIncome(index, { payerName: e.target.value })} />
              </Field>
              <Field label="Amount" htmlFor={`income-amount-${index}`}>
                <Input id={`income-amount-${index}`} type="number" min="0" step="0.01" value={source.amount} onChange={(e) => updateIncome(index, { amount: e.target.value })} />
              </Field>
              <Field label="Federal Withheld" htmlFor={`income-fed-${index}`}>
                <Input id={`income-fed-${index}`} type="number" min="0" step="0.01" value={source.federalWithheld} onChange={(e) => updateIncome(index, { federalWithheld: e.target.value })} />
              </Field>
              <Field label="State" htmlFor={`income-state-${index}`}>
                <select id={`income-state-${index}`} value={source.stateCode} onChange={(e) => updateIncome(index, { stateCode: e.target.value })} className={inputClass}>
                  {STATE_OPTIONS.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
                </select>
              </Field>
              <Field label="Description" htmlFor={`income-description-${index}`}>
                <Input id={`income-description-${index}`} value={source.description} onChange={(e) => updateIncome(index, { description: e.target.value })} />
              </Field>
            </div>
          </div>
        ))}
      </CollectionSection>

      <CollectionSection
        title="Business Profile"
        description="Business structure, activity, and home-office indicators unlock business deductions and forms."
        actionLabel="Add business"
        onAdd={() => setBusinesses([...businesses, {
          businessName: '',
          entityType: 'sole_proprietorship',
          taxClassification: 'sole_proprietorship',
          industry: '',
          occupation: '',
          stateOfFormation: state,
          usesHomeOffice: false,
          hasEmployees: false,
          has1099Contractors: false,
        }])}
      >
        {businesses.map((business, index) => (
          <div key={business.id ?? index} className="rounded-lg border border-border/70 p-4">
            <RowHeader title={`Business ${index + 1}`} onRemove={() => setBusinesses(businesses.filter((_, i) => i !== index))} />
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Business Name" htmlFor={`business-name-${index}`}>
                <Input id={`business-name-${index}`} value={business.businessName} onChange={(e) => updateBusiness(index, { businessName: e.target.value })} />
              </Field>
              <Field label="Entity Type" htmlFor={`business-entity-${index}`}>
                <select id={`business-entity-${index}`} value={business.entityType} onChange={(e) => updateBusiness(index, { entityType: e.target.value as BusinessEntityType })} className={inputClass}>
                  {BUSINESS_TYPES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </Field>
              <Field label="Tax Classification" htmlFor={`business-classification-${index}`}>
                <select id={`business-classification-${index}`} value={business.taxClassification} onChange={(e) => updateBusiness(index, { taxClassification: e.target.value as TaxClassification })} className={inputClass}>
                  {TAX_CLASSIFICATIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </Field>
              <Field label="Industry" htmlFor={`business-industry-${index}`}>
                <Input id={`business-industry-${index}`} value={business.industry} onChange={(e) => updateBusiness(index, { industry: e.target.value })} />
              </Field>
              <Field label="Occupation" htmlFor={`business-occupation-${index}`}>
                <Input id={`business-occupation-${index}`} value={business.occupation} onChange={(e) => updateBusiness(index, { occupation: e.target.value })} />
              </Field>
              <Field label="Formation State" htmlFor={`business-state-${index}`}>
                <select id={`business-state-${index}`} value={business.stateOfFormation} onChange={(e) => updateBusiness(index, { stateOfFormation: e.target.value })} className={inputClass}>
                  {STATE_OPTIONS.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Checkbox label="Uses home office" checked={business.usesHomeOffice} onChange={(value) => updateBusiness(index, { usesHomeOffice: value })} />
              <Checkbox label="Has employees" checked={business.hasEmployees} onChange={(value) => updateBusiness(index, { hasEmployees: value })} />
              <Checkbox label="Pays 1099 contractors" checked={business.has1099Contractors} onChange={(value) => updateBusiness(index, { has1099Contractors: value })} />
            </div>
          </div>
        ))}
      </CollectionSection>

      <CollectionSection
        title="Assets"
        description="Add homes, vehicles, equipment, and depreciable assets used by deductions and future forms."
        actionLabel="Add asset"
        onAdd={() => setAssets([...assets, {
          assetType: 'equipment',
          description: '',
          acquisitionDate: '',
          acquisitionCost: '',
          currentValue: '',
          stateCode: state,
          vehicleYear: '',
          vehicleMake: '',
          vehicleModel: '',
          businessUsePercentage: '',
          isDepreciable: true,
        }])}
      >
        {assets.map((asset, index) => (
          <div key={asset.id ?? index} className="rounded-lg border border-border/70 p-4">
            <RowHeader title={`Asset ${index + 1}`} onRemove={() => setAssets(assets.filter((_, i) => i !== index))} />
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Asset Type" htmlFor={`asset-type-${index}`}>
                <select id={`asset-type-${index}`} value={asset.assetType} onChange={(e) => updateAsset(index, { assetType: e.target.value as AssetType })} className={inputClass}>
                  {ASSET_TYPES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </Field>
              <Field label="Description" htmlFor={`asset-description-${index}`}>
                <Input id={`asset-description-${index}`} value={asset.description} onChange={(e) => updateAsset(index, { description: e.target.value })} />
              </Field>
              <Field label="Current Value" htmlFor={`asset-value-${index}`}>
                <Input id={`asset-value-${index}`} type="number" min="0" step="0.01" value={asset.currentValue} onChange={(e) => updateAsset(index, { currentValue: e.target.value })} />
              </Field>
              <Field label="Purchase Date" htmlFor={`asset-date-${index}`}>
                <Input id={`asset-date-${index}`} type="date" value={asset.acquisitionDate} onChange={(e) => updateAsset(index, { acquisitionDate: e.target.value })} />
              </Field>
              <Field label="Purchase Cost" htmlFor={`asset-cost-${index}`}>
                <Input id={`asset-cost-${index}`} type="number" min="0" step="0.01" value={asset.acquisitionCost} onChange={(e) => updateAsset(index, { acquisitionCost: e.target.value })} />
              </Field>
              <Field label="Business Use %" htmlFor={`asset-business-use-${index}`}>
                <Input id={`asset-business-use-${index}`} type="number" min="0" max="100" value={asset.businessUsePercentage} onChange={(e) => updateAsset(index, { businessUsePercentage: e.target.value })} />
              </Field>
            </div>
            {asset.assetType === 'vehicle' && (
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <Field label="Vehicle Year" htmlFor={`asset-vehicle-year-${index}`}>
                  <Input id={`asset-vehicle-year-${index}`} type="number" min="1900" max="2100" value={asset.vehicleYear} onChange={(e) => updateAsset(index, { vehicleYear: e.target.value })} />
                </Field>
                <Field label="Make" htmlFor={`asset-vehicle-make-${index}`}>
                  <Input id={`asset-vehicle-make-${index}`} value={asset.vehicleMake} onChange={(e) => updateAsset(index, { vehicleMake: e.target.value })} />
                </Field>
                <Field label="Model" htmlFor={`asset-vehicle-model-${index}`}>
                  <Input id={`asset-vehicle-model-${index}`} value={asset.vehicleModel} onChange={(e) => updateAsset(index, { vehicleModel: e.target.value })} />
                </Field>
              </div>
            )}
            <div className="mt-4">
              <Checkbox label="Depreciable asset" checked={asset.isDepreciable} onChange={(value) => updateAsset(index, { isDepreciable: value })} />
            </div>
          </div>
        ))}
      </CollectionSection>

      {readinessSummary && readinessSummary.missing.length > 0 && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm text-foreground">
          <p className="font-semibold">Profile still needs attention</p>
          <p className="mt-1 text-muted-foreground">{readinessSummary.missing.join(', ')}</p>
        </div>
      )}

      <div className="flex items-center space-x-4 pt-2">
        <Button type="submit" disabled={isPending} className="px-6">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save Profile
        </Button>
        {success && (
          <span className="text-sm text-success animate-fade-in flex items-center">
            <Check className="mr-1 h-4 w-4" /> Profile saved
          </span>
        )}
      </div>
    </form>
  );

  function updateResidency(index: number, patch: Partial<EditableResidency>) {
    setResidencies((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  function updateIncome(index: number, patch: Partial<EditableIncome>) {
    setIncomeSources((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  function updateBusiness(index: number, patch: Partial<EditableBusiness>) {
    setBusinesses((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  function updateAsset(index: number, patch: Partial<EditableAsset>) {
    setAssets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-background/60 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold text-foreground">{value}</p>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-t border-border/70 pt-6 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function CollectionSection({
  title,
  description,
  actionLabel,
  onAdd,
  children,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <Section title={title} description={description}>
      <div className="space-y-4">{children}</div>
      <Button type="button" variant="outline" onClick={onAdd}>
        <Plus className="mr-2 size-4" /> {actionLabel}
      </Button>
    </Section>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="text-sm font-semibold">{label}</Label>
      {children}
    </div>
  );
}

function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-foreground">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className={checkboxClass} />
      <span>{label}</span>
    </label>
  );
}

function RowHeader({ title, onRemove }: { title: string; onRemove: () => void }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <p className="text-sm font-semibold">{title}</p>
      <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${title}`}>
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}
