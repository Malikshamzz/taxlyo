import { describe, expect, it } from "vitest";
import {
  calculateDeductions,
  calculateEquipmentDeduction,
  calculateHomeOfficeDeduction,
  calculateMealsDeduction,
  calculateVehicleDeduction,
} from "../src/features/tax-engine/calculators/deductions";

describe("deduction golden cases", () => {
  it("selects actual home office method when it beats simplified", () => {
    const result = calculateHomeOfficeDeduction({
      officeSquareFootage: 100,
      totalSquareFootage: 1000,
      rentOrMortgageInterest: 24000,
      utilities: 3600,
      internetAndPhone: 1200,
    });

    expect(result.simplifiedAmount).toBe(500);
    expect(result.actualAmount).toBe(2880);
    expect(result.optimalMethod).toBe("actual");
    expect(result.appliedDeductionAmount).toBe(2880);
  });

  it("chooses standard mileage for vehicle expense scenario", () => {
    const result = calculateVehicleDeduction({
      businessMiles: 5000,
      totalMiles: 10000,
      gasAndOil: 3000,
      maintenanceAndRepairs: 1000,
      insurance: 2000,
      leasePayments: 0,
    });

    expect(result.standardMileageAmount).toBe(3625);
    expect(result.actualExpenseAmount).toBe(3000);
    expect(result.optimalMethod).toBe("standard_mileage");
  });

  it("applies equipment and meals limits", () => {
    expect(
      calculateEquipmentDeduction({
        assetCost: 3000,
        businessUsageRatio: 0.8,
        taxYear: 2026,
        acquiredDate: '2026-02-01',
        placedInServiceDate: '2026-02-01',
        isQualifiedBonusProperty: true,
      }).appliedDeductionAmount
    ).toBe(2400);

    expect(
      calculateEquipmentDeduction({
        assetCost: 3000,
        businessUsageRatio: 0.8,
        taxYear: 2026,
      }).appliedDeductionAmount,
    ).toBeNull();

    const meals = calculateMealsDeduction({
      businessMealsCost: 500,
      entertainmentCost: 1000,
    });

    expect(meals.appliedDeductionAmount).toBe(250);
    expect(meals.disallowedAmount).toBe(1250);
  });

  it("uses standard deduction when itemized deductions are lower", () => {
    const result = calculateDeductions({
      filingStatus: "single",
      businessType: "sole_proprietorship",
      claimedDeductions: [{ category: "business", amount: 5000 }],
      netSelfEmploymentIncome: 85000,
      seTaxDeductiblePortion: 6000,
      agiBeforeDeduction: 79000,
    });

    expect(result.chosenDeductionType).toBe("standard");
    expect(result.standardDeductionAmount).toBe(16100);
    expect(result.totalDeductionsValue).toBeGreaterThan(16100);
  });
});
