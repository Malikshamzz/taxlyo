import {
  TaxIntelligenceProfile,
  ProfileConfidence,
  ConfidenceEntry,
  DataSource,
} from '@/types/profile.types';

// ─── Constants ──────────────────────────────────────────────

const SOURCE_BASE_SCORES: Record<DataSource, number> = {
  document_extracted: 0.95,
  imported: 0.90,
  user_entered: 0.80,
  estimated: 0.50,
};

const DECAY_THRESHOLD_DAYS = 365;

// ─── Helpers ────────────────────────────────────────────────

function calculateAgeDecay(updatedAtString: string | undefined): { factor: number; reason: string } {
  if (!updatedAtString) return { factor: 1.0, reason: 'Current data' };
  const updatedAt = new Date(updatedAtString);
  const now = new Date();
  const diffTime = Math.abs(now.getTime() - updatedAt.getTime());
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays > DECAY_THRESHOLD_DAYS) {
    const years = (diffDays / 365).toFixed(1);
    return {
      factor: 0.80,
      reason: `Data is over ${years} years old`,
    };
  }
  return { factor: 1.0, reason: 'Data is fresh' };
}

// ─── Core confidence scoring engine ─────────────────────────

export function calculateConfidence(profile: TaxIntelligenceProfile): ProfileConfidence {
  const entries: ConfidenceEntry[] = [];

  // Helper to add confidence entry
  const addEntry = (
    field: string,
    module: import('@/types/profile.types').ProfileModuleName,
    source: DataSource,
    updatedAt: string,
    baseReason = 'Source reliability'
  ) => {
    const baseScore = SOURCE_BASE_SCORES[source] || 0.80;
    const decay = calculateAgeDecay(updatedAt);
    const finalScore = Math.round(baseScore * decay.factor * 100) / 100;

    entries.push({
      field,
      module,
      source,
      score: finalScore,
      lastUpdated: updatedAt || new Date().toISOString(),
      reason: decay.factor < 1.0 ? `${baseReason} (${decay.reason})` : baseReason,
    });
  };

  // 1. Personal Info
  if (profile.personal) {
    const source = (profile.personal.metadata.dataSource as DataSource) || 'user_entered';
    addEntry('personal.name', 'personal', source, profile.personal.updatedAt);
    if (profile.personal.ssnLast4 || profile.personal.itinLast4) {
      addEntry('personal.taxId', 'personal', source, profile.personal.updatedAt);
    }
  }

  // 2. Filing Profile
  if (profile.filing) {
    const source = (profile.filing.metadata.dataSource as DataSource) || 'user_entered';
    addEntry('filing.status', 'filing', source, profile.filing.updatedAt);
    if (profile.filing.priorYearAgiCents !== null) {
      const agiSource = (profile.filing.metadata.agiSource as DataSource) || source;
      addEntry('filing.priorYearAgi', 'filing', agiSource, profile.filing.updatedAt);
    }
  }

  // 3. Household Members
  profile.household.members.forEach((member, index) => {
    const source = (member.metadata.dataSource as DataSource) || 'user_entered';
    addEntry(`household.members[${index}].name`, 'household', source, member.updatedAt);
  });

  // 4. Income Sources
  profile.income.sources.forEach((source, index) => {
    const src = source.dataSource || 'user_entered';
    addEntry(
      `income.sources[${index}].amount`,
      'income',
      src,
      source.updatedAt,
      `Reported on ${source.incomeType.toUpperCase()} from ${source.payerName || 'unknown payer'}`
    );
  });

  // 5. Business Entries
  profile.business.businesses.forEach((biz, index) => {
    const source = (biz.metadata.dataSource as DataSource) || 'user_entered';
    addEntry(`business.businesses[${index}].entityType`, 'business', source, biz.updatedAt);
  });

  // 6. Assets
  profile.assets.assets.forEach((asset, index) => {
    const source = (asset.metadata.dataSource as DataSource) || 'user_entered';
    addEntry(`assets.assets[${index}].value`, 'assets', source, asset.updatedAt);
  });

  // 7. Investments
  profile.investments.accounts.forEach((acc, index) => {
    const source = (acc.metadata.dataSource as DataSource) || 'user_entered';
    addEntry(`investments.accounts[${index}].balance`, 'investments', source, acc.updatedAt);
  });

  // 8. Rental Properties
  profile.rentals.properties.forEach((prop, index) => {
    const source = (prop.metadata.dataSource as DataSource) || 'user_entered';
    addEntry(`rentals.properties[${index}].income`, 'rentals', source, prop.updatedAt);
  });

  // 9. State Residency
  profile.stateResidency.periods.forEach((period, index) => {
    const source = (period.metadata.dataSource as DataSource) || 'user_entered';
    addEntry(`stateResidency.periods[${index}].dates`, 'state_residency', source, period.updatedAt);
  });

  // 10. Deductions
  if (profile.deductions) {
    const source = (profile.deductions.preferences.metadata?.dataSource as DataSource) || 'user_entered';
    addEntry('deductions.preferences', 'deductions', source, profile.deductions.preferences.updatedAt);
  }

  // 11. Special Situations
  if (profile.specialSituations) {
    const source = (profile.specialSituations.situation.metadata.dataSource as DataSource) || 'user_entered';
    addEntry('specialSituations.questions', 'special_situations', source, profile.specialSituations.situation.updatedAt);
  }

  // ─── Cross-Module Consistency Rules (Flag Inconsistencies) ───

  // A. Self-employment income but no business profile
  const hasSelfEmploymentIncome = profile.income.sources.some(
    (s) => s.incomeType === 'self_employment' || s.incomeType === '1099_nec' || s.incomeType === '1099_k'
  );
  const hasBusinessProfiles = profile.business.businesses.length > 0;
  if (hasSelfEmploymentIncome && !hasBusinessProfiles) {
    entries.push({
      field: 'business.businesses',
      module: 'business',
      source: 'estimated',
      score: 0.30,
      lastUpdated: new Date().toISOString(),
      reason: 'Consistency Check: Self-employment income declared, but no business profile registered.',
    });
  }

  // B. Business profile but no business income source declared
  if (hasBusinessProfiles && !hasSelfEmploymentIncome) {
    entries.push({
      field: 'income.sources',
      module: 'income',
      source: 'estimated',
      score: 0.45,
      lastUpdated: new Date().toISOString(),
      reason: 'Consistency Check: Business profile registered, but no self-employment/1099 income source listed.',
    });
  }

  // C. Rental income but no rental property profile
  const hasRentalIncome = profile.income.sources.some((s) => s.incomeType === 'rental');
  const hasRentalProperties = profile.rentals.properties.length > 0;
  if (hasRentalIncome && !hasRentalProperties) {
    entries.push({
      field: 'rentals.properties',
      module: 'rentals',
      source: 'estimated',
      score: 0.30,
      lastUpdated: new Date().toISOString(),
      reason: 'Consistency Check: Rental income declared, but no rental property profile registered.',
    });
  }

  // D. Married filing status but no spouse declared in household members
  const status = profile.filing?.filingStatus;
  const hasSpouse = profile.household.members.some((m) => m.relationship === 'spouse');
  if ((status === 'married_jointly' || status === 'married_separately') && !hasSpouse) {
    entries.push({
      field: 'household.members',
      module: 'household',
      source: 'estimated',
      score: 0.20,
      lastUpdated: new Date().toISOString(),
      reason: 'Consistency Check: Married filing status chosen, but no spouse declared in household members.',
    });
  }

  // E. Single filing status but spouse declared
  if (status === 'single' && hasSpouse) {
    entries.push({
      field: 'household.members',
      module: 'household',
      source: 'estimated',
      score: 0.20,
      lastUpdated: new Date().toISOString(),
      reason: 'Consistency Check: Single filing status chosen, but a spouse is listed in household members.',
    });
  }

  // ─── Calculate Overall Confidence ──────────────────────────

  const lowConfidenceCount = entries.filter((e) => e.score < 0.70).length;
  const highConfidenceCount = entries.filter((e) => e.score >= 0.85).length;

  const overallScore = entries.length > 0
    ? Math.round((entries.reduce((sum, e) => sum + e.score, 0) / entries.length) * 100)
    : 100;

  return {
    overallScore,
    entries,
    lowConfidenceCount,
    highConfidenceCount,
  };
}
