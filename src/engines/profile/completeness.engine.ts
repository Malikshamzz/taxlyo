import {
  TaxIntelligenceProfile,
  ProfileCompleteness,
  ModuleScore,
  ProfileModuleName,
} from '@/types/profile.types';

interface FieldRule {
  field: string;
  label: string;
  isRequired: boolean;
  check: (profile: TaxIntelligenceProfile) => boolean;
}

// ─── Definition of Completeness Rules ────────────────────────

const personalRules: FieldRule[] = [
  { field: 'personal.firstName', label: 'First Name', isRequired: true, check: (p) => !!p.personal?.firstName },
  { field: 'personal.lastName', label: 'Last Name', isRequired: true, check: (p) => !!p.personal?.lastName },
  { field: 'personal.dateOfBirth', label: 'Date of Birth', isRequired: true, check: (p) => !!p.personal?.dateOfBirth },
  // Taxlyo is a planning product, not a tax-return e-file product. Do not
  // mislabel a profile as incomplete merely because it correctly does not
  // collect SSN/ITIN or banking credentials during planning onboarding.
  { field: 'personal.identification', label: 'SSN or ITIN', isRequired: false, check: (p) => !!p.personal?.ssnLast4 || !!p.personal?.itinLast4 },
  { field: 'personal.email', label: 'Email Address', isRequired: false, check: (p) => !!p.personal?.email },
  { field: 'personal.phone', label: 'Phone Number', isRequired: false, check: (p) => !!p.personal?.phone },
];

const filingRules: FieldRule[] = [
  { field: 'filing.filingStatus', label: 'Filing Status', isRequired: true, check: (p) => !!p.filing?.filingStatus },
  { field: 'filing.efileConsent', label: 'E-file Consent', isRequired: false, check: (p) => p.filing?.efileConsent !== undefined },
  { field: 'filing.priorYearAgi', label: 'Prior Year AGI', isRequired: false, check: (p) => p.filing?.priorYearAgiCents !== null && p.filing?.priorYearAgiCents !== undefined },
  { field: 'filing.priorYearPin', label: 'Prior Year PIN', isRequired: false, check: (p) => !!p.filing?.priorYearPin },
  { field: 'filing.directDepositRouting', label: 'Direct Deposit Routing Number', isRequired: false, check: (p) => !!p.filing?.directDepositRouting },
  { field: 'filing.directDepositAccount', label: 'Direct Deposit Account Number', isRequired: false, check: (p) => !!p.filing?.directDepositAccount },
];

const householdRules: FieldRule[] = [
  {
    field: 'household.spouse',
    label: 'Spouse Information',
    isRequired: true,
    check: (p) => {
      // Required if MFJ or MFS
      const status = p.filing?.filingStatus;
      if (status === 'married_jointly' || status === 'married_separately') {
        return p.household.members.some((m) => m.relationship === 'spouse' && !!m.firstName && !!m.lastName && !!m.dateOfBirth);
      }
      return true;
    },
  },
  {
    field: 'household.dependents',
    label: 'Dependent details',
    isRequired: false,
    check: (p) => {
      // Verify that dependents have birthdates and SSN-last4
      const dependents = p.household.members.filter((m) => m.relationship !== 'spouse');
      if (dependents.length === 0) return true;
      return dependents.every((d) => !!d.firstName && !!d.lastName && !!d.dateOfBirth && !!d.ssnLast4);
    },
  },
];

const stateResidencyRules: FieldRule[] = [
  { field: 'stateResidency.periods', label: 'Residency Periods', isRequired: true, check: (p) => p.stateResidency.periods.length > 0 },
  {
    field: 'stateResidency.primaryState',
    label: 'Primary State Selection',
    isRequired: true,
    check: (p) => p.stateResidency.periods.some((per) => per.isPrimary && !!per.stateCode),
  },
  {
    field: 'stateResidency.allocation',
    label: 'State Allocation Total',
    isRequired: true,
    check: (p) => {
      if (p.stateResidency.periods.length === 0) return false;
      const total = p.stateResidency.periods.reduce((sum, per) => sum + per.allocationPercent, 0);
      return Math.abs(total - 1.0) < 0.001; // Allow minor float inaccuracy
    },
  },
];

const incomeRules: FieldRule[] = [
  { field: 'income.sources', label: 'Income Sources Spec', isRequired: true, check: (p) => p.income.sources.length > 0 },
  {
    field: 'income.details',
    label: 'Income Details Completed',
    isRequired: true,
    check: (p) => {
      if (p.income.sources.length === 0) return false;
      return p.income.sources.every((s) => !!s.incomeType && s.amountCents > 0);
    },
  },
];

const businessRules: FieldRule[] = [
  {
    field: 'business.entries',
    label: 'Business Details',
    isRequired: true,
    check: (p) => {
      if (p.business.businesses.length === 0) return false;
      return p.business.businesses.every((b) => !!b.businessName && !!b.entityType && !!b.taxClassification);
    },
  },
];

const assetRules: FieldRule[] = [
  {
    field: 'assets.entries',
    label: 'Asset Details',
    isRequired: true,
    check: (p) => {
      if (p.assets.assets.length === 0) return false;
      return p.assets.assets.every((asset) => {
        if (!asset.description || !asset.assetType) return false;

        if (asset.assetType === 'vehicle') {
          return !!asset.vehicleYear && !!asset.vehicleMake && !!asset.vehicleModel;
        }

        if (['primary_home', 'second_home', 'rental_property', 'land'].includes(asset.assetType)) {
          return !!asset.addressLine1 && !!asset.city && !!asset.stateCode && !!asset.zipCode;
        }

        if (asset.assetType === 'equipment' && asset.isDepreciable) {
          return !!asset.depreciationMethod && asset.depreciationMethod !== 'none';
        }

        return true;
      });
    },
  },
];

const investmentRules: FieldRule[] = [
  {
    field: 'investments.entries',
    label: 'Investment Accounts',
    isRequired: true,
    check: (p) => {
      if (p.investments.accounts.length === 0) return false;
      return p.investments.accounts.every((i) => !!i.accountType);
    },
  },
];

const rentalRules: FieldRule[] = [
  {
    field: 'rentals.entries',
    label: 'Rental Properties',
    isRequired: true,
    check: (p) => {
      if (p.rentals.properties.length === 0) return false;
      return p.rentals.properties.every((r) => !!r.propertyType && !!r.addressLine1 && !!r.city && !!r.stateCode);
    },
  },
];

const deductionRules: FieldRule[] = [
  {
    field: 'deductions.method',
    label: 'Deduction Preference',
    // Taxlyo can accurately compare standard and itemized deductions when the
    // user selects "let Taxlyo decide". It is a valid planning response, not
    // missing information.
    isRequired: false,
    check: (p) => !!p.deductions?.preferences?.deductionMethodPreference,
  },
];

const specialSituationsRules: FieldRule[] = [
  { field: 'specialSituations.status', label: 'Special Situations Logged', isRequired: true, check: (p) => p.specialSituations !== null },
];

// ─── Module Relevance & Weighting ───────────────────────────

const moduleWeights: Record<ProfileModuleName, number> = {
  personal: 15,
  filing: 15,
  household: 10,
  income: 20,
  business: 10,
  assets: 5,
  investments: 5,
  rentals: 5,
  state_residency: 10,
  deductions: 3,
  special_situations: 2,
};

const getModuleRules = (moduleName: ProfileModuleName): FieldRule[] => {
  switch (moduleName) {
    case 'personal': return personalRules;
    case 'filing': return filingRules;
    case 'household': return householdRules;
    case 'income': return incomeRules;
    case 'business': return businessRules;
    case 'assets': return assetRules;
    case 'investments': return investmentRules;
    case 'rentals': return rentalRules;
    case 'state_residency': return stateResidencyRules;
    case 'deductions': return deductionRules;
    case 'special_situations': return specialSituationsRules;
  }
};

const getModuleLabel = (moduleName: ProfileModuleName): string => {
  switch (moduleName) {
    case 'personal': return 'Personal Info';
    case 'filing': return 'Filing Status';
    case 'household': return 'Household & Dependents';
    case 'income': return 'Income Sources';
    case 'business': return 'Business Profile';
    case 'assets': return 'Assets';
    case 'investments': return 'Investments';
    case 'rentals': return 'Rental Properties';
    case 'state_residency': return 'State Residency';
    case 'deductions': return 'Deductions';
    case 'special_situations': return 'Special Situations';
  }
};

/**
 * Dynamically determines if a profile module is relevant based on the user's situation.
 */
export function isModuleRelevant(moduleName: ProfileModuleName, profile: TaxIntelligenceProfile): boolean {
  switch (moduleName) {
    case 'business':
      // A 1099-K is not automatically business income. It becomes relevant
      // only after the user confirms that it represents business activity.
      const hasBusinessIncome = profile.income.sources.some(
        (source) => {
          if (source.incomeType === 'self_employment' || source.incomeType === '1099_nec') return true;
          const metadata = source.metadata;
          return source.incomeType === '1099_k'
            && typeof metadata === 'object'
            && metadata !== null
            && !Array.isArray(metadata)
            && (metadata as Record<string, unknown>).isBusinessActivity === true;
        }
      );
      return hasBusinessIncome || profile.business.businesses.length > 0;

    case 'rentals':
      // Rentals are relevant if rental income exists or rental properties are added
      const hasRentalIncome = profile.income.sources.some((s) => s.incomeType === 'rental');
      return hasRentalIncome || profile.rentals.properties.length > 0;

    case 'household':
      // Household is relevant if user is married or has dependents declared
      const isMarried = profile.filing?.filingStatus === 'married_jointly' || profile.filing?.filingStatus === 'married_separately';
      return isMarried || profile.household.members.length > 0;

    case 'assets':
      // Rental information lives in its own normalized module. Do not demand
      // a duplicate asset record just because a user has rental income.
      return profile.assets.assets.length > 0;

    case 'investments':
      // Income records supply tax totals; an account record is optional unless
      // the user chooses to track contribution and basis information.
      return profile.investments.accounts.length > 0;

    case 'special_situations':
      // This planning onboarding flow intentionally has no special-situation
      // inputs. If a future flow records one, its module can contribute, but
      // an absent module must not block a factual planning-completion score.
      return profile.specialSituations !== null;

    default:
      // Core modules are always relevant
      return true;
  }
}

// ─── Score Calculator ───────────────────────────────────────

export function calculateCompleteness(profile: TaxIntelligenceProfile): ProfileCompleteness {
  const moduleScores: ModuleScore[] = [];
  const missingRequiredFields: string[] = [];
  const missingOptionalFields: string[] = [];

  let weightedScoreSum = 0;
  let totalActiveWeight = 0;
  let completedModulesCount = 0;

  const modules: ProfileModuleName[] = [
    'personal',
    'filing',
    'household',
    'income',
    'business',
    'assets',
    'investments',
    'rentals',
    'state_residency',
    'deductions',
    'special_situations',
  ];

  for (const moduleName of modules) {
    const isRelevant = isModuleRelevant(moduleName, profile);
    const rules = getModuleRules(moduleName);
    const label = getModuleLabel(moduleName);

    // If a module is not relevant, we treat it as complete (100%) but do not include it in weighted score,
    // or we can exclude its weight. Excluding its weight is cleaner.
    if (!isRelevant) {
      moduleScores.push({
        module: moduleName,
        label,
        score: 100,
        maxScore: 100,
        missingFields: [],
        isRequired: false,
      });
      continue;
    }

    const requiredRules = rules.filter((r) => r.isRequired);
    const optionalRules = rules.filter((r) => !r.isRequired);

    const missingFields: string[] = [];

    // Calculate required score
    let completedRequired = 0;
    for (const rule of requiredRules) {
      const passed = rule.check(profile);
      if (passed) {
        completedRequired++;
      } else {
        missingFields.push(rule.label);
        missingRequiredFields.push(`${label}: ${rule.label}`);
      }
    }

    // Optional fields do not decrease the core score but are tracked
    for (const rule of optionalRules) {
      const passed = rule.check(profile);
      if (!passed) {
        missingOptionalFields.push(`${label}: ${rule.label}`);
      }
    }

    const requiredCount = requiredRules.length;
    // If there are no required rules (e.g. specialSituations is just binary check), check if any rule passes
    const score = requiredCount === 0
      ? (rules.every((r) => r.check(profile)) ? 100 : 0)
      : Math.round((completedRequired / requiredCount) * 100);

    if (score === 100) {
      completedModulesCount++;
    }

    moduleScores.push({
      module: moduleName,
      label,
      score,
      maxScore: 100,
      missingFields,
      isRequired: true,
    });

    const weight = moduleWeights[moduleName];
    weightedScoreSum += (score * weight);
    totalActiveWeight += weight;
  }

  const overallScore = totalActiveWeight > 0
    ? Math.round(weightedScoreSum / totalActiveWeight)
    : 100;

  return {
    overallScore,
    modules: moduleScores,
    missingRequiredFields,
    missingOptionalFields,
    completedModules: completedModulesCount,
    totalModules: moduleScores.filter((m) => m.isRequired).length,
  };
}
