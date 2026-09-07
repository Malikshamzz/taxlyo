import type { BusinessEntityType, FilingStatus, TaxYear } from "@/shared/types/domain";
import type { StateCode } from "@/data/tax/2026/states/income-tax";
import type {
  BusinessBenchmarkRole,
  BusinessExpenseCategory,
  SalesTaxNexusRule,
} from "@/data/tax/2026/business";

export type BusinessModel =
  | "freelancer"
  | "creator"
  | "influencer"
  | "agency"
  | "llc"
  | "s_corp"
  | "startup"
  | "ecommerce"
  | "saas"
  | "shopify"
  | "remote_services";

export type ProductTaxabilityType =
  | "tangible_goods"
  | "digital_products"
  | "saas"
  | "services"
  | "marketplace_facilitated";

export interface BusinessExpenseInput {
  id?: string;
  category: BusinessExpenseCategory;
  amount: number;
  description?: string;
  businessUsePercent?: number;
  isReimbursed?: boolean;
  hasReceipt?: boolean;
}

export interface CategorizedBusinessExpense {
  id?: string;
  category: BusinessExpenseCategory;
  amount: number;
  deductibleAmount: number;
  disallowedAmount: number;
  scheduleCLine: string;
  appliedDeductiblePercent: number;
  substantiation: string[];
  notes: string[];
  warnings: string[];
}

export interface ExpenseCategorizationResult {
  totalBookExpenses: number;
  totalDeductibleExpenses: number;
  totalDisallowedExpenses: number;
  expenses: CategorizedBusinessExpense[];
  byCategory: Record<string, number>;
  warnings: string[];
}

export interface BusinessIncomeByState {
  stateCode: StateCode;
  grossSales: number;
  taxableSales?: number;
  transactionCount?: number;
  marketplaceSales?: number;
  productType?: ProductTaxabilityType;
}

export interface SalesTaxNexusExposure {
  stateCode: StateCode;
  stateName: string;
  hasNexus: boolean;
  approachingNexus: boolean;
  exposureLevel: "none" | "monitor" | "approaching" | "triggered" | "review";
  salesAmount: number;
  transactionCount: number;
  revenueThreshold: number | null;
  transactionThreshold: number | null;
  thresholdTest: SalesTaxNexusRule["thresholdTest"];
  registrationAction: "none" | "monitor" | "prepare_registration" | "register_and_collect" | "review_local_only";
  taxability: "taxable" | "not_taxable" | "mixed" | "review_required";
  notes: string[];
}

export interface SalesTaxNexusResult {
  exposures: SalesTaxNexusExposure[];
  triggeredStates: StateCode[];
  approachingStates: StateCode[];
  reviewStates: StateCode[];
  warnings: string[];
}

export interface PayrollEmployeeInput {
  id?: string;
  annualWages: number;
  stateCode?: StateCode;
  subjectToFuta?: boolean;
  stateUnemploymentRate?: number;
  stateUnemploymentWageBase?: number;
}

export interface PayrollTaxEstimate {
  employeeWages: number;
  employerSocialSecurityTax: number;
  employerMedicareTax: number;
  employerFutaTax: number;
  employerStateUnemploymentTax: number;
  employeeSocialSecurityWithholding: number;
  employeeMedicareWithholding: number;
  employeeAdditionalMedicareWithholding: number;
  totalEmployerPayrollTax: number;
  totalEmployeeFicaWithholding: number;
}

export interface OwnerCompensationInput {
  netBusinessProfit: number;
  role: BusinessBenchmarkRole["role"];
  ownerServiceHours?: number;
  fullTimeHours?: number;
  marketCompensationOverride?: number;
  currentSalary?: number;
  filingStatus: FilingStatus;
  taxYear?: TaxYear;
}

export interface OwnerCompensationResult {
  marketCompensation: number;
  serviceRatio: number;
  reasonableCompensationTarget: number;
  recommendedSalary: number;
  distributions: number;
  salaryToProfitRatio: number;
  payrollTaxOnSalary: PayrollTaxEstimate;
  soleProprietorSelfEmploymentTax: number;
  estimatedPayrollTaxSavingsVsSoleProp: number;
  riskLevel: "low" | "medium" | "high";
  warnings: string[];
  sourceLabel: string;
}

export interface BusinessTaxProfileInput {
  id?: string;
  taxYear?: TaxYear;
  businessModel: BusinessModel;
  entityType: BusinessEntityType;
  filingStatus: FilingStatus;
  homeState: StateCode;
  grossReceipts: number;
  businessExpenses: BusinessExpenseInput[];
  incomeByState?: BusinessIncomeByState[];
  priorYearTaxLiability?: number;
  priorYearAdjustedGrossIncome?: number;
  ownerRole?: BusinessBenchmarkRole["role"];
  ownerServiceHours?: number;
  ownerSalary?: number;
  employees?: PayrollEmployeeInput[];
}

export interface BusinessTaxProfile {
  id: string;
  taxYear: TaxYear;
  businessModel: BusinessModel;
  entityType: BusinessEntityType;
  filingStatus: FilingStatus;
  homeState: StateCode;
  grossReceipts: number;
  expenses: ExpenseCategorizationResult;
  netBusinessProfit: number;
  incomeByState: BusinessIncomeByState[];
  priorYearTaxLiability: number;
  priorYearAdjustedGrossIncome: number;
  ownerRole: BusinessBenchmarkRole["role"];
  ownerServiceHours: number;
  ownerSalary: number;
  employees: PayrollEmployeeInput[];
}

export interface DeductionOptimizationRecommendation {
  id: string;
  label: string;
  estimatedTaxImpact: number;
  confidence: "low" | "medium" | "high";
  requiredInputs: string[];
  explanation: string;
}

export interface EntityComparisonResult {
  entityType: BusinessEntityType;
  displayName: string;
  grossReceipts: number;
  deductibleExpenses: number;
  ownerSalary: number;
  distributions: number;
  federalIncomeTax: number;
  stateIncomeTax: number;
  selfEmploymentTax: number;
  employerPayrollTax: number;
  corporateTax: number;
  totalTax: number;
  netAfterTaxIncome: number;
  savingsVsSoleProprietor: number;
  complianceRisk: "low" | "medium" | "high";
  notes: string[];
}

/**
 * The business-tax feature is a planning surface only. It is intentionally
 * separate from the canonical Schedule C, payroll, and return adapters until
 * those packages have released rule/fact/worksheet evidence.
 */
export interface BusinessTaxCalculationScope {
  status: "planning_only";
  filingReady: false;
  reasons: readonly string[];
}

export interface BusinessTaxSimulationResult {
  calculationScope: BusinessTaxCalculationScope;
  profile: BusinessTaxProfile;
  payroll: PayrollTaxEstimate;
  ownerCompensation: OwnerCompensationResult | null;
  quarterly: {
    safeHarborTotal: null;
    quarterlyPaymentAmount: null;
    paymentSchedule: readonly unknown[];
    underpaymentRisk: "needs_review";
    reviewReasons: readonly string[];
  };
  salesTaxNexus: SalesTaxNexusResult;
  entityComparisons: EntityComparisonResult[];
  deductionRecommendations: DeductionOptimizationRecommendation[];
}
