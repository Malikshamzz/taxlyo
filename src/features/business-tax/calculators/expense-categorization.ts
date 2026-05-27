import { BUSINESS_EXPENSE_RULES } from "@/data/tax/2026/business";
import type {
  BusinessExpenseInput,
  CategorizedBusinessExpense,
  ExpenseCategorizationResult,
} from "../types";

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

function normalizePercent(value: number | undefined): number {
  if (value === undefined) return 1;
  if (value > 1) return Math.min(1, Math.max(0, value / 100));
  return Math.min(1, Math.max(0, value));
}

export function categorizeBusinessExpense(expense: BusinessExpenseInput): CategorizedBusinessExpense {
  const rule = BUSINESS_EXPENSE_RULES[expense.category] ?? BUSINESS_EXPENSE_RULES.unknown;
  const warnings: string[] = [];
  const businessUsePercent = rule.requiresBusinessUsePercent
    ? normalizePercent(expense.businessUsePercent)
    : 1;
  const reimbursedPercent = expense.isReimbursed ? 0 : 1;
  const appliedDeductiblePercent = rule.defaultDeductiblePercent * businessUsePercent * reimbursedPercent;
  const deductibleAmount = money(Math.max(0, expense.amount) * appliedDeductiblePercent);
  const disallowedAmount = money(Math.max(0, expense.amount) - deductibleAmount);

  if (rule.requiresBusinessUsePercent && expense.businessUsePercent === undefined) {
    warnings.push("Business-use percentage was not supplied; TaxLayer used 100% for planning and flags this for substantiation.");
  }

  if (!expense.hasReceipt && deductibleAmount > 0) {
    warnings.push("Receipt or equivalent evidence is missing.");
  }

  if (expense.isReimbursed) {
    warnings.push("Reimbursed expenses are excluded from deductible expenses.");
  }

  return {
    id: expense.id,
    category: rule.category,
    amount: money(Math.max(0, expense.amount)),
    deductibleAmount,
    disallowedAmount,
    scheduleCLine: rule.scheduleCLine,
    appliedDeductiblePercent: Number(appliedDeductiblePercent.toFixed(4)),
    substantiation: rule.substantiation,
    notes: rule.notes,
    warnings,
  };
}

export function categorizeBusinessExpenses(expenses: BusinessExpenseInput[]): ExpenseCategorizationResult {
  const categorized = expenses.map(categorizeBusinessExpense);
  const warnings = categorized.flatMap((expense) =>
    expense.warnings.map((warning) => `${expense.category}: ${warning}`),
  );
  const byCategory = categorized.reduce<Record<string, number>>((totals, expense) => {
    totals[expense.category] = money((totals[expense.category] ?? 0) + expense.deductibleAmount);
    return totals;
  }, {});

  return {
    totalBookExpenses: money(categorized.reduce((sum, expense) => sum + expense.amount, 0)),
    totalDeductibleExpenses: money(categorized.reduce((sum, expense) => sum + expense.deductibleAmount, 0)),
    totalDisallowedExpenses: money(categorized.reduce((sum, expense) => sum + expense.disallowedAmount, 0)),
    expenses: categorized,
    byCategory,
    warnings,
  };
}
