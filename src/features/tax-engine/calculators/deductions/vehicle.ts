export interface VehicleCalculationProps {
  businessMiles: number;
  totalMiles: number;
  gasAndOil: number;
  maintenanceAndRepairs: number;
  insurance: number;
  leasePayments: number;
  vehicleDepreciation?: number;
  tollsAndParking?: number; // Fully deductible in both methods
}

export interface VehicleDeductionResult {
  standardMileageAmount: number;
  actualExpenseAmount: number;
  optimalMethod: 'standard_mileage' | 'actual_expense';
  appliedDeductionAmount: number;
  businessUsageRatio: number;
  explanation: string;
}

// 2026 Standard IRS mileage rate is estimated at $0.67 per mile
const STANDARD_MILEAGE_RATE = 0.67;

/**
 * Calculates vehicle deduction using Standard Mileage vs Actual Expenses.
 */
export function calculateVehicleDeduction(
  props: VehicleCalculationProps
): VehicleDeductionResult {
  const {
    businessMiles,
    totalMiles,
    gasAndOil,
    maintenanceAndRepairs,
    insurance,
    leasePayments,
    vehicleDepreciation = 0,
    tollsAndParking = 0
  } = props;

  // 1. Standard Mileage Rate Method
  const standardMileageAmount = Number(
    (businessMiles * STANDARD_MILEAGE_RATE + tollsAndParking).toFixed(2)
  );

  // 2. Actual Expenses Method
  let actualExpenseAmount = 0;
  let businessUsageRatio = 0;

  if (totalMiles > 0 && businessMiles > 0) {
    businessUsageRatio = Number((businessMiles / totalMiles).toFixed(4));
    const totalOperatingCosts =
      gasAndOil + maintenanceAndRepairs + insurance + leasePayments + vehicleDepreciation;
    actualExpenseAmount = Number(
      (totalOperatingCosts * businessUsageRatio + tollsAndParking).toFixed(2)
    );
  }

  // 3. Selection
  const optimalMethod =
    actualExpenseAmount > standardMileageAmount ? 'actual_expense' : 'standard_mileage';
  const appliedDeductionAmount =
    optimalMethod === 'actual_expense' ? actualExpenseAmount : standardMileageAmount;

  const explanation =
    optimalMethod === 'actual_expense'
      ? `The Actual Expense method is optimal, allowing you to deduct $${appliedDeductionAmount} based on your business usage ratio (${(businessUsageRatio * 100).toFixed(2)}%) and high operating costs.`
      : `The Standard Mileage method ($${STANDARD_MILEAGE_RATE}/mile) is optimal, providing a deduction of $${appliedDeductionAmount} and requiring only a simple mileage log rather than tracking gas and maintenance receipts.`;

  return {
    standardMileageAmount,
    actualExpenseAmount,
    optimalMethod,
    appliedDeductionAmount,
    businessUsageRatio,
    explanation
  };
}
