export interface AnnualForecastInput {
  baseIncome: number;
  baseDeductions: number;
  growthRate: number; // e.g. 0.05 for 5%
  baseFederalTax: number;
  baseStateTax: number;
  baseSeTax: number;
}

export interface AnnualForecastItem {
  year: number;
  projectedGrossIncome: number;
  projectedDeductions: number;
  projectedFederalTax: number;
  projectedStateTax: number;
  projectedSeTax: number;
  projectedTotalTax: number;
  projectedNetIncome: number;
}

/**
 * Computes tax forecasting models over multiple years based on projected income growth.
 */
export function generateAnnualForecast(
  input: AnnualForecastInput,
  forecastYearsCount: number = 3
): AnnualForecastItem[] {
  const { baseIncome, baseDeductions, growthRate, baseFederalTax, baseStateTax, baseSeTax } = input;
  const currentYear = new Date().getFullYear();

  const forecast: AnnualForecastItem[] = [];

  for (let i = 1; i <= forecastYearsCount; i++) {
    const year = currentYear + i;
    const factor = Math.pow(1 + growthRate, i);

    const projectedGrossIncome = Number((baseIncome * factor).toFixed(2));
    const projectedDeductions = Number((baseDeductions * factor).toFixed(2));

    // Proportional approximation of future tax liabilities based on growth factor
    const projectedFederalTax = Number((baseFederalTax * factor).toFixed(2));
    const projectedStateTax = Number((baseStateTax * factor).toFixed(2));
    const projectedSeTax = Number((baseSeTax * factor).toFixed(2));

    const projectedTotalTax = Number(
      (projectedFederalTax + projectedStateTax + projectedSeTax).toFixed(2)
    );
    const projectedNetIncome = Number((projectedGrossIncome - projectedTotalTax).toFixed(2));

    forecast.push({
      year,
      projectedGrossIncome,
      projectedDeductions,
      projectedFederalTax,
      projectedStateTax,
      projectedSeTax,
      projectedTotalTax,
      projectedNetIncome
    });
  }

  return forecast;
}
