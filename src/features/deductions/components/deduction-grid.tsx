import { DeductionCard } from "./deduction-card";

const deductions = [
  { name: "Home office", estimatedSavings: 1500, eligibilityConfidence: "moderate", documentationRisk: "medium" },
  { name: "Equipment", estimatedSavings: 2400, eligibilityConfidence: "high", documentationRisk: "low" },
  { name: "Internet and phone", estimatedSavings: 950, eligibilityConfidence: "high", documentationRisk: "low" },
  { name: "Travel", estimatedSavings: 1200, eligibilityConfidence: "moderate", documentationRisk: "medium" },
  { name: "Meals", estimatedSavings: 420, eligibilityConfidence: "moderate", documentationRisk: "high" },
] as const;

export function DeductionGrid() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {deductions.map((deduction) => (
        <DeductionCard key={deduction.name} {...deduction} />
      ))}
    </div>
  );
}
