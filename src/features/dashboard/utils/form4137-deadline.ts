/**
 * IRS Publication 531 sets the employer report deadline on the 10th day of
 * the following month and extends a weekend/holiday deadline to the next
 * non-weekend, non-holiday day. January 10–12 cannot be a federal holiday.
 */
export function form4137DecemberReportingDeadline(receiptTaxYear: number): string {
  if (!Number.isInteger(receiptTaxYear) || receiptTaxYear < 1900 || receiptTaxYear > 9998) {
    throw new RangeError('A valid tip receipt tax year is required.');
  }

  const deadline = new Date(Date.UTC(receiptTaxYear + 1, 0, 10));
  const weekday = deadline.getUTCDay();
  if (weekday === 6) deadline.setUTCDate(12);
  if (weekday === 0) deadline.setUTCDate(11);
  return `January ${deadline.getUTCDate()}, ${receiptTaxYear + 1}`;
}
