import type { ScheduleCExpenseCategory } from '@/engines/tax/accuracy/federal-schedule-c-accuracy';

/**
 * Versioned inventory of how the currently loaded Phase 3 columns relate to
 * the research Schedule C input contract. This is a review specification,
 * not an adapter: it never returns fact values or Schedule C engine inputs.
 */
export const PHASE3_PERSISTED_ENGINE_MAPPING_CONTRACT_VERSION =
  'phase3-persisted-engine-mapping-v1' as const;

export type Phase3PersistedEngineMappingTable =
  | 'tax_businesses'
  | 'tax_1099_forms'
  | 'tax_business_receipts'
  | 'tax_business_expenses'
  | 'tax_business_vehicles'
  | 'tax_business_home_offices'
  | 'tax_business_assets';

export type Phase3EngineMappingDisposition =
  | 'identity_only'
  | 'candidate'
  | 'classification_required'
  | 'not_representable';

export interface Phase3PersistedEngineFieldMapping {
  readonly field: string;
  readonly disposition: Phase3EngineMappingDisposition;
  readonly engineTarget: string | null;
  /** Explains the gate or why a target must not be inferred. */
  readonly reviewRequirement: string;
}

const identity = (field: string, reviewRequirement: string): Phase3PersistedEngineFieldMapping => ({
  field,
  disposition: 'identity_only',
  engineTarget: null,
  reviewRequirement,
});

const candidate = (
  field: string,
  engineTarget: string,
  reviewRequirement: string,
): Phase3PersistedEngineFieldMapping => ({
  field,
  disposition: 'candidate',
  engineTarget,
  reviewRequirement,
});

const classified = (
  field: string,
  engineTarget: string,
  reviewRequirement: string,
): Phase3PersistedEngineFieldMapping => ({
  field,
  disposition: 'classification_required',
  engineTarget,
  reviewRequirement,
});

const unrepresented = (field: string, reviewRequirement: string): Phase3PersistedEngineFieldMapping => ({
  field,
  disposition: 'not_representable',
  engineTarget: null,
  reviewRequirement,
});

/**
 * Every Phase 3 field selected by the persisted review loader appears exactly
 * once here. Candidate means shape-compatible only; every amount still needs
 * independent evidence, exact-year rules, reconciliation, and release review.
 */
export const PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS = {
  tax_businesses: [
    identity('id', 'Owner-scoped row identity; retain for traceability only.'),
    identity('tax_profile_id', 'Server-selected ownership scope; never a tax fact.'),
    identity('tax_year', 'Exact-year scope; use only with a separately reviewed annual package.'),
    candidate('business_name', 'business.businessName', 'Requires an independently reconciled business identity.'),
    classified('recipient', 'business.recipient', 'The entered recipient is a taxpayer claim; verify Schedule C ownership and separately resolve any qualified-joint-venture or community-property allocation.'),
    classified('entity_type', 'business eligibility', 'The engine contract does not model partnership or statutory-employee treatment; reject unsupported entity scope.'),
    classified('activity_type', 'business activity classification', 'Descriptive values do not establish the tax character or Schedule C eligibility of an activity.'),
    unrepresented('principal_activity_code', 'The Schedule C input has no activity-code field; preserve it for form preparation only after its meaning is reviewed.'),
    classified('accounting_method', 'business.accountingMethod', 'The engine supports cash/accrual only; the persisted value other is not mappable, and method eligibility/elections are not established.'),
    candidate('is_specified_service_trade_or_business', 'business.isSpecifiedServiceTradeOrBusiness', 'Requires reviewed trade/business facts and a released QBI path.'),
    candidate('uses_agricultural_or_horticultural_cooperative', 'business.usesAgriculturalOrHorticulturalCooperative', 'Requires reviewed cooperative and Form 8995-A facts.'),
  ],
  tax_1099_forms: [
    identity('id', 'Source-form row identity; retain for correction-chain traceability only.'),
    identity('tax_profile_id', 'Server-selected ownership scope; never a tax fact.'),
    identity('business_id', 'Owner/year-validated relationship; compare this form recipient with the taxpayer-reported business recipient and resolve any mismatch or joint allocation.'),
    candidate('payer_name', 'forms1099*.payerName', 'Requires reconciliation to the retained source form and payer identity.'),
    classified('form_type', 'forms1099Nec | forms1099K | forms1099Misc', 'Selects a source-form input family but does not establish that its amount is Schedule C income.'),
    classified('recipient', 'forms1099*.recipient', 'A form recipient does not establish one consistent recipient for all income, expenses, Schedule SE, or QBI of the business.'),
    candidate('reporting_status', 'forms1099*.reportingStatus', 'Use only after the complete same-type, same-recipient correction graph is independently reconciled.'),
    candidate('corrects_form_id', 'forms1099*.correctsFormId', 'Preserve the validated correction edge; never sum an original and its corrected replacement.'),
    classified('nec_box1_nonemployee_compensation_cents', 'forms1099Nec.box1NonemployeeCompensationCents', 'Information-return income must be reconciled to activity and receipts; it is not automatically taxable business income.'),
    candidate('nec_box4_federal_income_tax_withheld_cents', 'forms1099Nec.box4FederalIncomeTaxWithheldCents', 'Requires source-form and return-payment reconciliation outside Schedule C profit.'),
    classified('k_box1a_gross_amount_cents', 'forms1099K.box1aGrossPaymentAmountCents', 'Gross payments require transaction-level reconciliation for refunds, fees, transfers, personal sales, and amounts already in the ledger.'),
    candidate('k_box4_federal_income_tax_withheld_cents', 'forms1099K.box4FederalIncomeTaxWithheldCents', 'Requires source-form and return-payment reconciliation outside Schedule C profit.'),
    classified('misc_box1_rents_cents', 'forms1099Misc.box1RentsCents', 'Schedule C versus rental/other-form treatment is not represented by a persisted classification.'),
    classified('misc_box2_royalties_cents', 'forms1099Misc.box2RoyaltiesCents', 'Schedule C versus royalty/other-form treatment is not represented by a persisted classification.'),
    classified('misc_box3_other_income_cents', 'forms1099Misc.box3OtherIncomeCents', 'Business versus nonbusiness classification is absent from the persisted ledger.'),
    candidate('misc_box4_federal_income_tax_withheld_cents', 'forms1099Misc.box4FederalIncomeTaxWithheldCents', 'Requires source-form and return-payment reconciliation outside Schedule C profit.'),
    classified('payment_processor_fees_cents', 'forms1099K.paymentProcessorFeesIncludedCents', 'The separate receipts ledger can also store fees; a non-overlap reconciliation is required to prevent double counting.'),
    classified('nominee_amount_cents', 'receiptsReconciliation.nomineeDistributionsToPartnersCents', 'The source row does not establish a partner/nominee relationship or reconcile the recipient and amount.'),
  ],
  tax_business_receipts: [
    identity('id', 'Owner-scoped row identity; retain for traceability only.'),
    identity('tax_profile_id', 'Server-selected ownership scope; never a tax fact.'),
    identity('business_id', 'Owner/year-validated relationship; must match the independently reviewed business.'),
    identity('cogs_workpaper_reported', 'Server-set submission metadata only; distinguishes an explicitly submitted Part III workpaper from older receipt rows and is never an engine input.'),
    classified('gross_sales_or_receipts_cents', 'receiptsReconciliation.grossReceiptsPerTaxpayerLedgerCents', 'Must reconcile to books, source forms, platform transactions, and nonduplicated sales.'),
    candidate('returns_and_allowances_cents', 'receiptsReconciliation.customerRefundsCents', 'Requires source-supported refund/allowance classification and gross-to-net reconciliation.'),
    classified('chargebacks_cents', 'receiptsReconciliation.chargebacksCents', 'Must distinguish chargebacks from refunds, processor fees, and duplicate reductions.'),
    classified('unreported_cash_receipts_cents', 'receiptsReconciliation.unreportedCashReceiptsCents', 'Requires contemporaneous source records and reconciliation against deposits and reported receipts.'),
    unrepresented('payment_platform_gross_cents', 'The engine needs classified direct platform sales, not raw platform gross; reconcile it with Form 1099-K and the books before deriving a value.'),
    classified('payment_platform_fees_deducted_cents', 'receiptsReconciliation.paymentPlatformFeesDeductedAtSourceCents', 'Must be reconciled once across this ledger and Form 1099-K fee fields to prevent omission or duplication.'),
    classified('nominee_distributions_cents', 'receiptsReconciliation.nomineeDistributionsToPartnersCents', 'Generic nominee distributions do not establish partner status, ownership, or the correct reporting form.'),
    classified('cost_of_goods_sold_cents', 'receiptsReconciliation.costOfGoodsSoldCents', 'A stored total is not the Schedule C Part III inventory/purchases computation; inventory-method eligibility, accounting changes, and source reconciliation remain unresolved.'),
    classified('inventory_valuation_method', 'cogsWorkpaper.inventoryValuationMethod', 'The reported line 33 method needs inventory-method eligibility and source review before it can be used.'),
    classified('other_inventory_valuation_method_explanation', 'cogsWorkpaper.otherInventoryValuationMethodExplanation', 'A reported explanation does not establish an allowed method or required attachment.'),
    classified('quantities_costs_or_valuations_changed', 'cogsWorkpaper.quantitiesCostsOrValuationsChanged', 'The reported line 34 answer and explanation require source and accounting-method review.'),
    classified('quantities_costs_or_valuations_change_explanation', 'cogsWorkpaper.quantitiesCostsOrValuationsChangeExplanation', 'A reported line 34 explanation is not a reviewed accounting-method change analysis.'),
    classified('inventory_accounting_method_changed', 'cogsWorkpaper.inventoryAccountingMethodChanged', 'A reported method-change flag requires Form 3115 and section 481(a) analysis; changes remain unsupported.'),
    classified('beginning_inventory_cents', 'cogsWorkpaper.beginningInventoryCents', 'Requires source reconciliation to the prior-year ending inventory and any explanation of differences.'),
    classified('prior_year_ending_inventory_cents', 'cogsWorkpaper.priorYearEndingInventoryCents', 'Requires prior-year return/source reconciliation; absence is not zero.'),
    classified('prior_year_ending_inventory_not_applicable_reason', 'cogsWorkpaper.priorYearEndingInventoryNotApplicableReason', 'A taxpayer explanation does not establish that prior-year inventory is legally inapplicable.'),
    classified('beginning_inventory_difference_explanation', 'cogsWorkpaper.beginningInventoryDifferenceExplanation', 'A taxpayer explanation does not reconcile the opening inventory difference to source records.'),
    classified('purchases_cents', 'cogsWorkpaper.purchasesCents', 'Purchases require invoice review, capitalization/UNICAP analysis, and duplicate-expense checks.'),
    classified('personal_use_withdrawals_cents', 'cogsWorkpaper.personalUseWithdrawalsCents', 'Requires source-supported personal-use classification and line 36 reconciliation.'),
    classified('cost_of_labor_cents', 'cogsWorkpaper.costOfLaborCents', 'Requires payroll/source review, exclusion of taxpayer services, capitalization analysis, and duplicate checks.'),
    classified('labor_includes_taxpayer_services', 'cogsWorkpaper.laborIncludesTaxpayerServices', 'A reported answer is an explicit blocker when taxpayer services are included; it is not independently verified.'),
    classified('materials_and_supplies_cents', 'cogsWorkpaper.materialsAndSuppliesCents', 'Requires source review and cost classification; ordinary expenses must not be duplicated.'),
    classified('other_costs_cents', 'cogsWorkpaper.otherCostsCents', 'Requires detailed source classification, capitalization/UNICAP review, and duplicate-expense checks.'),
    classified('ending_inventory_cents', 'cogsWorkpaper.endingInventoryCents', 'Requires year-end inventory counts, valuation, cutoff, and method review.'),
    classified('other_business_income_cents', 'receiptsReconciliation.otherBusinessIncomeCents', 'Requires source/form classification, Part I line 6 reconciliation, and de-duplication from Form 1099-MISC Box 3.'),
  ],
  tax_business_expenses: [
    identity('id', 'Owner-scoped row identity; retain for traceability only.'),
    identity('tax_profile_id', 'Server-selected ownership scope; never a tax fact.'),
    identity('business_id', 'Owner/year-validated relationship; must match the independently reviewed business.'),
    classified('category', 'expenses[].category', 'Use only the explicit value map below; unsupported, combined, or special categories remain blocked.'),
    candidate('description', 'expenses[].description', 'Retain for source review and required line-level detail; free text never determines deductibility.'),
    candidate('gross_amount_cents', 'expenses[].grossAmountCents', 'Requires independent source-document review and business-purpose/ordinary-necessary analysis.'),
    classified('business_use_percentage', 'expenses[].businessUsePercent', 'Requires source-supported allocation; the taxpayer-entered percentage is not evidence.'),
    unrepresented('deductible_amount_cents', 'The engine recomputes allowed amounts from gross expense and business use; this persisted subtotal is a reconciliation assertion and must not be fed back as an input.'),
    classified('payment_source', 'expenses[].paymentSource', 'Use only the explicit value map below; other is unresolved and funding source alone does not prove deductibility.'),
    classified('documentation_verified', 'expenses[].documentationVerified', 'A stored true is a taxpayer/database assertion, not independent source verification; never use it to unlock an expense.'),
    classified('is_personal_disallowed', 'expenses[].isPersonalExpense', 'A stored classification requires independent review; false cannot establish business purpose.'),
    classified('capitalization_required', 'expense eligibility / asset linkage', 'The engine has no expense-to-asset link; capitalized items must be reconciled to a distinct asset without duplication.'),
  ],
  tax_business_vehicles: [
    identity('id', 'Owner-scoped row identity; retain for traceability only.'),
    identity('tax_profile_id', 'Server-selected ownership scope; never a tax fact.'),
    identity('business_id', 'Owner/year-validated relationship; must match the independently reviewed business.'),
    candidate('vehicle_description', 'vehicles[].vehicleDescription', 'Requires matching the vehicle to source records and any asset/depreciation history.'),
    candidate('date_placed_in_service', 'vehicles[].placedInServiceDate', 'Requires source evidence and coordination with the first-year method/election history.'),
    classified('calculation_method', 'vehicles[].method', 'Requires prior-year use/election history and proof the selected method is legally available.'),
    classified('business_miles', 'vehicles[].businessMiles', 'Requires a contemporaneous mileage log; the persisted verification flag is not independent evidence.'),
    classified('commuting_miles', 'vehicles[].commutingMiles', 'Requires source-supported mileage and commuting classification.'),
    classified('personal_miles', 'vehicles[].personalMiles', 'Requires source-supported total-use allocation and reconciliation to business miles.'),
    classified('documentation_verified', 'vehicles[].documentationVerified', 'A stored true is a taxpayer/database assertion, not independent IRC §274(d) substantiation.'),
    classified('actual_fuel_repairs_insurance_cents', 'vehicles[].actualFuelRepairsInsuranceCents', 'Requires source-document review, business-use allocation, and duplicate-expense reconciliation.'),
    classified('actual_depreciation_cents', 'vehicles[].actualDepreciationCents', 'Requires Form 4562/asset-ledger reconciliation; do not duplicate depreciation recorded in the asset table.'),
    candidate('disposition_date', 'vehicles[].dispositionDate', 'Requires a complete disposition and business-use history.'),
    candidate('sale_proceeds_cents', 'vehicles[].saleProceedsCents', 'Requires source-form and adjusted-basis/recapture reconciliation.'),
  ],
  tax_business_home_offices: [
    identity('id', 'Owner-scoped row identity; retain for traceability only.'),
    identity('tax_profile_id', 'Server-selected ownership scope; never a tax fact.'),
    identity('business_id', 'Owner/year-validated relationship; must match the independently reviewed business.'),
    candidate('calculation_method', 'homeOffice.method', 'Requires reviewed election/history and eligibility for the selected method.'),
    classified('office_square_footage', 'homeOffice.officeSquareFeet', 'Requires a source-supported measurement and exclusive/regular-use review.'),
    classified('total_home_square_footage', 'homeOffice.totalHomeSquareFeet', 'Required for an actual-expense allocation; must be source-supported and consistent with office area.'),
    classified('is_exclusive_use', 'homeOffice.isExclusiveUse', 'Taxpayer assertion alone does not establish the statutory test.'),
    classified('is_regular_use', 'homeOffice.isRegularUse', 'Taxpayer assertion alone does not establish the statutory test.'),
    classified('is_principal_place_of_business', 'homeOffice.isPrincipalPlaceOfBusiness', 'Requires review of the actual administrative/management and client-use facts.'),
    candidate('direct_expenses_cents', 'homeOffice.directExpensesCents', 'Requires line-level source review and current-year Form 8829 treatment.'),
    unrepresented('indirect_utilities_insurance_cents', 'This omits repairs and other Form 8829 costs, while the engine accepts one combined utilities/insurance/repairs field; do not map a partial subtotal into it.'),
    candidate('indirect_rent_mortgage_cents', 'homeOffice.indirectRentOrMortgageCents', 'Requires allocation and coordination with mortgage interest, real property taxes, and Form 8829 limits.'),
    candidate('prior_year_carryforward_cents', 'homeOffice.priorYearCarryforwardCents', 'Requires a reconciled prior-year Form 8829 carryforward and applicable limitation ordering.'),
  ],
  tax_business_assets: [
    identity('id', 'Owner-scoped row identity; retain for traceability only.'),
    identity('tax_profile_id', 'Server-selected ownership scope; never a tax fact.'),
    identity('business_id', 'Owner/year-validated relationship; must match the independently reviewed business.'),
    candidate('asset_description', 'capitalAssets[].description', 'Requires matching to invoices, placed-in-service facts, and the fixed-asset history.'),
    classified('asset_type', 'capitalAssets[].assetType', 'Vehicle is not a supported capital-asset enum; property classification and recovery class require review.'),
    candidate('date_placed_in_service', 'capitalAssets[].placedInServiceDate', 'Placed-in-service date is not acquisition/contract date; that missing fact is material to the 2025–2026 bonus transition.'),
    candidate('cost_basis_cents', 'capitalAssets[].costBasisCents', 'Requires basis, business-use, and prior-year depreciation reconciliation.'),
    classified('business_use_percentage', 'capitalAssets[].businessUsePercent', 'Requires source-supported business-use allocation and listed-property review where applicable.'),
    classified('is_de_minimis_safe_harbor', 'capitalAssets[].isDeMinimisSafeHarbor', 'Requires invoice-level amount, accounting-policy, book treatment, and annual election facts.'),
    classified('section_179_elected_cents', 'capitalAssets[].section179AmountCents', 'The engine also requires an explicit election flag and complete Form 4562 limits/eligibility; a stored amount alone is insufficient.'),
    classified('bonus_depreciation_claimed', 'capitalAssets[].claimBonusDepreciation', 'The ledger lacks acquisition/contract date, qualified-property facts, and complete Form 4562 election support.'),
    unrepresented('bonus_depreciation_rate_percent', 'The engine chooses year-specific treatment from reviewed facts; it must not accept a taxpayer-entered rate as authority.'),
    classified('recovery_period_years', 'capitalAssets[].recoveryPeriodYears', 'Requires property-class, convention, and method reconciliation to Form 4562.'),
    classified('depreciation_method', 'depreciation election/treatment', 'The engine input does not accept this persisted method field; supported elections must be reconstructed from reviewed facts.'),
    candidate('prior_depreciation_cents', 'capitalAssets[].priorDepreciationCents', 'Requires the complete prior-year depreciation schedule and adjusted-basis reconciliation.'),
    candidate('disposition_date', 'capitalAssets[].dispositionDate', 'Requires complete property use, disposition, and recapture facts.'),
    candidate('sale_proceeds_cents', 'capitalAssets[].saleProceedsCents', 'Requires source-form proceeds and adjusted-basis reconciliation.'),
    unrepresented('section_1245_recapture_cents', 'The engine computes a limited research recapture amount; this persisted asserted subtotal is not an engine input and cannot replace Form 4797/Form 4562 reconciliation.'),
  ],
} as const satisfies Record<
  Phase3PersistedEngineMappingTable,
  readonly Phase3PersistedEngineFieldMapping[]
>;

export const PHASE3_PERSISTED_ENGINE_SELECT_COLUMNS = Object.fromEntries(
  Object.entries(PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS).map(([table, mappings]) => [
    table,
    mappings.map(({ field }) => field).join(','),
  ]),
) as Record<Phase3PersistedEngineMappingTable, string>;

/** Explicit enum normalization. Null targets stay blocked and must not be coerced. */
export const PHASE3_PERSISTED_EXPENSE_CATEGORY_MAPPING = {
  advertising: { engineCategory: 'advertising', disposition: 'candidate' },
  car_and_truck: { engineCategory: null, disposition: 'not_representable' },
  commissions_and_fees: { engineCategory: 'commissions_and_fees', disposition: 'candidate' },
  contract_labor: { engineCategory: 'contract_labor', disposition: 'candidate' },
  depletion: { engineCategory: null, disposition: 'not_representable' },
  employee_benefits: { engineCategory: 'employee_benefits', disposition: 'candidate' },
  insurance: { engineCategory: 'business_insurance', disposition: 'classification_required' },
  legal_and_professional: { engineCategory: null, disposition: 'not_representable' },
  office_expense: { engineCategory: 'office_supplies', disposition: 'classification_required' },
  pension_profit_sharing: { engineCategory: null, disposition: 'not_representable' },
  rent_lease_vehicles_machinery_equipment: { engineCategory: 'rent_lease_vehicles_machinery', disposition: 'candidate' },
  rent_lease_other_business_property: { engineCategory: 'rent_lease_other_property', disposition: 'candidate' },
  repairs_and_maintenance: { engineCategory: 'repairs_and_maintenance', disposition: 'candidate' },
  supplies: { engineCategory: 'office_supplies', disposition: 'classification_required' },
  taxes_and_licenses: { engineCategory: 'taxes_and_licenses', disposition: 'candidate' },
  travel: { engineCategory: 'travel', disposition: 'candidate' },
  deductible_meals: { engineCategory: 'deductible_meals_50', disposition: 'classification_required' },
  utilities: { engineCategory: 'utilities', disposition: 'candidate' },
  software_subscriptions: { engineCategory: 'software_subscription', disposition: 'candidate' },
  internet_and_phone: { engineCategory: null, disposition: 'not_representable' },
  bank_and_processing_fees: { engineCategory: 'bank_and_processing_fees', disposition: 'classification_required' },
  other_expenses: { engineCategory: 'other_expenses', disposition: 'classification_required' },
} as const satisfies Record<
  string,
  { readonly engineCategory: ScheduleCExpenseCategory | null; readonly disposition: Phase3EngineMappingDisposition }
>;

export const PHASE3_PERSISTED_PAYMENT_SOURCE_MAPPING = {
  business_account: 'business_bank_account',
  personal_account: 'personal_bank_account',
  credit_card: 'credit_card',
  cash: 'cash',
  other: null,
} as const satisfies Readonly<Record<string, string | null>>;

export const PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS = [
  'Phase 3 persisted-to-engine mapping contract v1 is an explicit field review specification only; it emits no Schedule C inputs and calculation remains prohibited.',
  'Phase 3 recipient is now captured for new business records, but legacy rows without an explicit recipient and jointly owned allocations remain blocked; entity/activity scope is also not fully represented by the Schedule C engine contract.',
  'Phase 3 Forms 1099-K and 1099-MISC and receipt totals lack the row-level income classification and non-overlap reconciliation required before Schedule C mapping.',
  'Phase 3 Schedule C Part III worksheet fields are taxpayer-reported review inputs only; no source-reconciled inventory method, capitalization/UNICAP, cost classification, duplication, or released Part III-to-line 42 reconciliation is available.',
  'Phase 3 expense categories and amounts still require explicit classification; persisted deductible subtotals and documentation booleans are not independent evidence.',
  'Phase 3 vehicle and home-office records lack complete independently reviewed substantiation and form-line inputs; vehicle depreciation and asset depreciation can overlap.',
  'Phase 3 asset rows lack complete acquisition, qualified-property, election, and Form 4562 facts; asserted depreciation and recapture subtotals cannot be used as engine inputs.',
] as const;

export function summarizePhase3PersistedEngineMapping() {
  const fieldMappings = Object.values(PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS).flat();
  const dispositionCounts: Record<Phase3EngineMappingDisposition, number> = {
    identity_only: 0,
    candidate: 0,
    classification_required: 0,
    not_representable: 0,
  };
  for (const mapping of fieldMappings) dispositionCounts[mapping.disposition] += 1;

  return {
    contractVersion: PHASE3_PERSISTED_ENGINE_MAPPING_CONTRACT_VERSION,
    status: 'blocked' as const,
    calculationPermitted: false as const,
    projectedFieldCount: fieldMappings.length,
    dispositionCounts,
    releaseBlockers: PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS,
  };
}
