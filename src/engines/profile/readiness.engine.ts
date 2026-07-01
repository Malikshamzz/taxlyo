import {
  TaxIntelligenceProfile,
  ProfileReadiness,
  ReadinessBlocker,
} from '@/types/profile.types';

export function calculateReadiness(profile: TaxIntelligenceProfile): ProfileReadiness {
  const blockers: ReadinessBlocker[] = [];
  const warnings: ReadinessBlocker[] = [];
  const forms: Set<string> = new Set(['Form 1040']); // Form 1040 is always required

  // ─── 1. Blocking Checks (Filing Preventers) ────────────────

  // A. Personal Info checks
  if (!profile.personal) {
    blockers.push({
      module: 'personal',
      field: 'personal',
      severity: 'blocking',
      message: 'Personal profile is completely missing.',
      irsFormRef: 'Form 1040 Page 1',
    });
  } else {
    if (!profile.personal.firstName) {
      blockers.push({
        module: 'personal',
        field: 'firstName',
        severity: 'blocking',
        message: 'First name is required for filing.',
        irsFormRef: 'Form 1040 Page 1',
      });
    }
    if (!profile.personal.lastName) {
      blockers.push({
        module: 'personal',
        field: 'lastName',
        severity: 'blocking',
        message: 'Last name is required for filing.',
        irsFormRef: 'Form 1040 Page 1',
      });
    }
    if (!profile.personal.dateOfBirth) {
      blockers.push({
        module: 'personal',
        field: 'dateOfBirth',
        severity: 'blocking',
        message: 'Date of birth is required for IRS verification.',
        irsFormRef: 'Form 1040 Page 1',
      });
    }
    const hasTaxId = profile.personal.hasItin
      ? !!profile.personal.itinLast4
      : !!profile.personal.ssnLast4;
    if (!hasTaxId) {
      blockers.push({
        module: 'personal',
        field: 'ssnLast4',
        severity: 'blocking',
        message: profile.personal.hasItin
          ? 'ITIN last 4 digits are required.'
          : 'SSN last 4 digits are required.',
        irsFormRef: 'Form 1040 Page 1',
      });
    }
  }

  // B. Filing Status checks
  if (!profile.filing) {
    blockers.push({
      module: 'filing',
      field: 'filing',
      severity: 'blocking',
      message: 'Filing profile details are missing.',
      irsFormRef: 'Form 1040 Page 1',
    });
  } else {
    if (!profile.filing.filingStatus) {
      blockers.push({
        module: 'filing',
        field: 'filingStatus',
        severity: 'blocking',
        message: 'Filing status must be selected.',
        irsFormRef: 'Form 1040 Page 1',
      });
    }
    if (!profile.filing.efileConsent) {
      blockers.push({
        module: 'filing',
        field: 'efileConsent',
        severity: 'blocking',
        message: 'Consent to e-file must be accepted.',
        irsFormRef: 'Form 8879',
      });
    }
  }

  // C. Household checks
  const status = profile.filing?.filingStatus;
  if (status === 'married_jointly' || status === 'married_separately') {
    const hasSpouse = profile.household.members.some((m) => m.relationship === 'spouse');
    if (!hasSpouse) {
      blockers.push({
        module: 'household',
        field: 'members',
        severity: 'blocking',
        message: 'Filing status is married, but spouse info is missing from household.',
        irsFormRef: 'Form 1040 Page 1',
      });
    } else {
      const spouse = profile.household.members.find((m) => m.relationship === 'spouse')!;
      if (!spouse.firstName || !spouse.lastName || !spouse.dateOfBirth || !spouse.ssnLast4) {
        blockers.push({
          module: 'household',
          field: 'members',
          severity: 'blocking',
          message: 'Spouse details (name, DOB, SSN last 4) are incomplete.',
          irsFormRef: 'Form 1040 Page 1',
        });
      }
    }
  }

  // D. State Residency checks
  if (profile.stateResidency.periods.length === 0) {
    blockers.push({
      module: 'state_residency',
      field: 'periods',
      severity: 'blocking',
      message: 'At least one state residency period must be declared.',
      irsFormRef: 'State Tax Returns',
    });
  } else {
    const hasPrimary = profile.stateResidency.periods.some((p) => p.isPrimary);
    if (!hasPrimary) {
      blockers.push({
        module: 'state_residency',
        field: 'periods',
        severity: 'blocking',
        message: 'A primary state of residency must be designated.',
        irsFormRef: 'State Tax Returns',
      });
    }
  }

  // E. Income Source checks
  if (profile.income.sources.length === 0) {
    warnings.push({
      module: 'income',
      field: 'sources',
      severity: 'warning',
      message: 'No income sources have been declared.',
      irsFormRef: 'Form 1040 Line 1',
    });
  } else {
    profile.income.sources.forEach((s, idx) => {
      if (!s.amountCents || s.amountCents <= 0) {
        blockers.push({
          module: 'income',
          field: `sources[${idx}].amountCents`,
          severity: 'blocking',
          message: `Income source of type ${s.incomeType.toUpperCase()} has an invalid or zero amount.`,
          irsFormRef: 'Form 1040 Line 1',
        });
      }
    });
  }

  // ─── 2. Warning Checks (Recommendations/Potential Rejection Preventers) ───

  if (profile.filing) {
    if (profile.filing.priorYearAgiCents === null || profile.filing.priorYearAgiCents === undefined) {
      warnings.push({
        module: 'filing',
        field: 'priorYearAgiCents',
        severity: 'warning',
        message: 'Prior year AGI is missing. This is required for IRS self-verification and e-file approval.',
        irsFormRef: 'Form 1040 Signature Block',
      });
    }
    if (!profile.filing.priorYearPin && !profile.filing.identityProtectionPin) {
      warnings.push({
        module: 'filing',
        field: 'priorYearPin',
        severity: 'warning',
        message: 'Prior year PIN or Identity Protection PIN (IP PIN) is missing. If you have one, please add it to avoid rejection.',
        irsFormRef: 'Form 1040 Signature Block',
      });
    }
    if (!profile.filing.directDepositRouting || !profile.filing.directDepositAccount) {
      warnings.push({
        module: 'filing',
        field: 'directDepositAccount',
        severity: 'warning',
        message: 'Direct deposit information is missing. Your tax refund will be mailed as a paper check, which takes longer.',
        irsFormRef: 'Form 1040 Lines 35b-d',
      });
    }
  }

  // Dependent details warnings
  const dependents = profile.household.members.filter((m) => m.relationship !== 'spouse');
  dependents.forEach((dep, idx) => {
    if (!dep.ssnLast4) {
      warnings.push({
        module: 'household',
        field: `members[${idx}].ssnLast4`,
        severity: 'warning',
        message: `Dependent ${dep.firstName} is missing SSN last 4 digits.`,
        irsFormRef: 'Form 1040 Dependents Section',
      });
    }
    if (dep.monthsLivedInHome === null || dep.monthsLivedInHome === undefined) {
      warnings.push({
        module: 'household',
        field: `members[${idx}].monthsLivedInHome`,
        severity: 'warning',
        message: `Dependent ${dep.firstName} has unspecified months lived in home.`,
        irsFormRef: 'Form 1040 Dependents Section',
      });
    }
  });

  // Business profile missing warnings
  const hasSelfEmployment = profile.income.sources.some(
    (s) => s.incomeType === 'self_employment' || s.incomeType === '1099_nec' || s.incomeType === '1099_k'
  );
  if (hasSelfEmployment && profile.business.businesses.length === 0) {
    warnings.push({
      module: 'business',
      field: 'businesses',
      severity: 'warning',
      message: 'Self-employment income declared, but no business profile exists. It is recommended to complete the business details.',
      irsFormRef: 'Schedule C',
    });
  }

  // Rental profile warnings
  const hasRental = profile.income.sources.some((s) => s.incomeType === 'rental');
  if (hasRental && profile.rentals.properties.length === 0) {
    warnings.push({
      module: 'rentals',
      field: 'properties',
      severity: 'warning',
      message: 'Rental income declared, but no rental property is registered. You must specify rental details.',
      irsFormRef: 'Schedule E',
    });
  }

  // ─── 3. IRS Form Detections ────────────────────────────────

  // W-2
  if (profile.income.sources.some((s) => s.incomeType === 'w2')) {
    forms.add('Form W-2 (Wage Statement)');
  }

  // Self Employment / 1099-NEC / 1099-K
  if (hasSelfEmployment) {
    forms.add('Schedule C (Business Profit/Loss)');
    forms.add('Schedule SE (Self-Employment Tax)');
  }

  // Rental / Royalties
  if (hasRental || profile.income.sources.some((s) => s.incomeType === 'royalties')) {
    forms.add('Schedule E (Supplemental Income/Loss)');
  }

  // Dividends / Interest
  const hasInterestOrDividends = profile.income.sources.some(
    (s) => s.incomeType === 'dividends_ordinary' || s.incomeType === 'dividends_qualified' || s.incomeType === 'interest'
  );
  if (hasInterestOrDividends) {
    forms.add('Schedule B (Interest & Ordinary Dividends)');
  }

  // Capital Gains / Stocks / Crypto
  const hasCapitalGains = profile.income.sources.some(
    (s) => s.incomeType === 'crypto' || s.incomeType === 'stock_gains' || s.incomeType === 'stock_losses'
  );
  if (hasCapitalGains) {
    forms.add('Schedule D (Capital Gains & Losses)');
    forms.add('Form 8949 (Sales & Dispositions of Capital Assets)');
  }

  // Unemployment
  if (profile.income.sources.some((s) => s.incomeType === 'unemployment')) {
    forms.add('Schedule 1 (Additional Income/Adjustments)');
    forms.add('Form 1099-G (Government Payments)');
  }

  // Retirement distribution
  if (profile.income.sources.some((s) => s.incomeType === 'retirement_distribution')) {
    forms.add('Form 1099-R (Retirement Distributions)');
  }

  // Social Security
  if (profile.income.sources.some((s) => s.incomeType === 'social_security')) {
    forms.add('Form SSA-1099 (Social Security Benefit)');
  }

  // Alimony
  if (profile.income.sources.some((s) => s.incomeType === 'alimony') || (profile.specialSituations?.situation.alimonyPaidCents || 0) > 0) {
    forms.add('Schedule 1 (Additional Income/Adjustments)');
  }

  // Partnerships / S-Corp K1s
  const hasK1 = profile.income.sources.some(
    (s) => s.incomeType === 'partnership_k1' || s.incomeType === 's_corp_k1' || s.incomeType === 'trust_k1'
  );
  if (hasK1) {
    forms.add('Schedule K-1 (Partner/Shareholder Share)');
    forms.add('Schedule E (Supplemental Income/Loss)');
  }

  // Itemized Deductions
  if (profile.deductions?.preferences?.deductionMethodPreference === 'itemized') {
    forms.add('Schedule A (Itemized Deductions)');
  }

  // Student loan interest or Educator Expenses
  const hasStudentLoanInterest = (profile.deductions?.preferences?.studentLoanInterestCents || 0) > 0;
  const hasEducatorExpenses = (profile.deductions?.preferences?.educatorExpensesCents || 0) > 0 || (profile.specialSituations?.situation.isEducator);
  if (hasStudentLoanInterest || hasEducatorExpenses) {
    forms.add('Schedule 1 (Additional Income/Adjustments)');
  }

  // Foreign Accounts (FBAR)
  if (profile.specialSituations?.situation.hasForeignAccounts) {
    forms.add('Schedule B (Part III Foreign Accounts)');
  }
  if (profile.specialSituations?.situation.hasFbarRequirement) {
    forms.add('FinCEN Form 114 (FBAR)');
  }
  if (profile.specialSituations?.situation.hasFatcaRequirement) {
    forms.add('Form 8938 (FATCA Statement)');
  }

  // Alternative Minimum Tax (AMT)
  if (profile.specialSituations?.situation.isAmtLikely || profile.specialSituations?.situation.exercisedIso) {
    forms.add('Form 6251 (Alternative Minimum Tax)');
  }

  // ─── 4. Calculation of Readiness Score ────────────────────

  const isReadyToFile = blockers.length === 0;

  // Simple readiness scoring algorithm:
  // Starts at 100. Each blocking issue deducts 15 points. Each warning deducts 5 points.
  // Floor at 0.
  const score = Math.max(0, 100 - (blockers.length * 15) - (warnings.length * 5));

  return {
    overallScore: score,
    isReadyToFile,
    blockers,
    warnings,
    requiredFormsDetected: Array.from(forms),
  };
}
