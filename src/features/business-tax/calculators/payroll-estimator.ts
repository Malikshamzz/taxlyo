import { PAYROLL_TAX_RULES_2026 } from "@/data/tax/2026/business";
import type { PayrollEmployeeInput, PayrollTaxEstimate } from "../types";

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

export function calculatePayrollTaxForEmployee(employee: PayrollEmployeeInput): PayrollTaxEstimate {
  const wages = Math.max(0, employee.annualWages);
  const rules = PAYROLL_TAX_RULES_2026;
  const socialSecurityWages = Math.min(wages, rules.socialSecurityWageBase);
  const employerSocialSecurityTax = socialSecurityWages * rules.socialSecurityEmployerRate;
  const employerMedicareTax = wages * rules.medicareEmployerRate;
  const employeeSocialSecurityWithholding = socialSecurityWages * rules.socialSecurityEmployeeRate;
  const employeeMedicareWithholding = wages * rules.medicareEmployeeRate;
  const employeeAdditionalMedicareWithholding =
    Math.max(0, wages - rules.additionalMedicareThresholds.single) * rules.additionalMedicareRate;
  const employerFutaTax = employee.subjectToFuta === false
    ? 0
    : Math.min(wages, rules.futaWageBase) * rules.futaNetRateWithFullStateCredit;
  const stateUnemploymentRate = employee.stateUnemploymentRate ?? rules.defaultStateUnemploymentRate;
  const stateUnemploymentWageBase = employee.stateUnemploymentWageBase ?? rules.defaultStateUnemploymentWageBase;
  const employerStateUnemploymentTax = Math.min(wages, stateUnemploymentWageBase) * stateUnemploymentRate;
  const totalEmployerPayrollTax =
    employerSocialSecurityTax + employerMedicareTax + employerFutaTax + employerStateUnemploymentTax;

  return {
    employeeWages: money(wages),
    employerSocialSecurityTax: money(employerSocialSecurityTax),
    employerMedicareTax: money(employerMedicareTax),
    employerFutaTax: money(employerFutaTax),
    employerStateUnemploymentTax: money(employerStateUnemploymentTax),
    employeeSocialSecurityWithholding: money(employeeSocialSecurityWithholding),
    employeeMedicareWithholding: money(employeeMedicareWithholding),
    employeeAdditionalMedicareWithholding: money(employeeAdditionalMedicareWithholding),
    totalEmployerPayrollTax: money(totalEmployerPayrollTax),
    totalEmployeeFicaWithholding: money(
      employeeSocialSecurityWithholding + employeeMedicareWithholding + employeeAdditionalMedicareWithholding,
    ),
  };
}

export function calculatePayrollTaxEstimate(employees: PayrollEmployeeInput[]): PayrollTaxEstimate {
  return employees.map(calculatePayrollTaxForEmployee).reduce<PayrollTaxEstimate>(
    (total, employee) => ({
      employeeWages: money(total.employeeWages + employee.employeeWages),
      employerSocialSecurityTax: money(total.employerSocialSecurityTax + employee.employerSocialSecurityTax),
      employerMedicareTax: money(total.employerMedicareTax + employee.employerMedicareTax),
      employerFutaTax: money(total.employerFutaTax + employee.employerFutaTax),
      employerStateUnemploymentTax: money(total.employerStateUnemploymentTax + employee.employerStateUnemploymentTax),
      employeeSocialSecurityWithholding: money(
        total.employeeSocialSecurityWithholding + employee.employeeSocialSecurityWithholding,
      ),
      employeeMedicareWithholding: money(total.employeeMedicareWithholding + employee.employeeMedicareWithholding),
      employeeAdditionalMedicareWithholding: money(
        total.employeeAdditionalMedicareWithholding + employee.employeeAdditionalMedicareWithholding,
      ),
      totalEmployerPayrollTax: money(total.totalEmployerPayrollTax + employee.totalEmployerPayrollTax),
      totalEmployeeFicaWithholding: money(total.totalEmployeeFicaWithholding + employee.totalEmployeeFicaWithholding),
    }),
    {
      employeeWages: 0,
      employerSocialSecurityTax: 0,
      employerMedicareTax: 0,
      employerFutaTax: 0,
      employerStateUnemploymentTax: 0,
      employeeSocialSecurityWithholding: 0,
      employeeMedicareWithholding: 0,
      employeeAdditionalMedicareWithholding: 0,
      totalEmployerPayrollTax: 0,
      totalEmployeeFicaWithholding: 0,
    },
  );
}
