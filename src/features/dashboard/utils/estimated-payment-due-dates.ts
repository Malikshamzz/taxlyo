import type { DashboardTaxYear } from './dashboard-tax-year';

export interface EstimatedPaymentDueDate {
  readonly installment: string;
  readonly dueDate: string;
}

const paymentDueDates: Readonly<Record<DashboardTaxYear, readonly EstimatedPaymentDueDate[]>> = {
  2024: [
    { installment: '1st estimated tax payment', dueDate: 'April 15, 2024' },
    { installment: '2nd estimated tax payment', dueDate: 'June 17, 2024' },
    { installment: '3rd estimated tax payment', dueDate: 'September 16, 2024' },
    { installment: '4th estimated tax payment', dueDate: 'January 15, 2025' },
  ],
  2025: [
    { installment: '1st estimated tax payment', dueDate: 'April 15, 2025' },
    { installment: '2nd estimated tax payment', dueDate: 'June 16, 2025' },
    { installment: '3rd estimated tax payment', dueDate: 'September 15, 2025' },
    { installment: '4th estimated tax payment', dueDate: 'January 15, 2026' },
  ],
  2026: [
    { installment: '1st estimated tax payment', dueDate: 'April 15, 2026' },
    { installment: '2nd estimated tax payment', dueDate: 'June 15, 2026' },
    { installment: '3rd estimated tax payment', dueDate: 'September 15, 2026' },
    { installment: '4th estimated tax payment', dueDate: 'January 15, 2027' },
  ],
};

export function getEstimatedPaymentDueDates(taxYear: DashboardTaxYear): readonly EstimatedPaymentDueDate[] {
  return paymentDueDates[taxYear];
}

export function getEstimatedPaymentSourceUrl(taxYear: DashboardTaxYear): string {
  return taxYear === 2026
    ? 'https://www.irs.gov/pub/irs-pdf/f1040es.pdf'
    : `https://www.irs.gov/pub/irs-prior/f1040es--${taxYear}.pdf`;
}
