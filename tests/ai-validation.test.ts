import { describe, expect, it } from "vitest";
import { aiValidationEngine } from "../src/lib/ai-validation/engine";

describe("AI tax output validation", () => {
  it("requires structured recommendation safety fields", () => {
    const report = aiValidationEngine.validateRecommendationPayload({
      summary: "Review home office eligibility.",
      estimatedImpact: 500,
      assumptions: ["Dedicated workspace is used regularly and exclusively for business."],
      riskLevel: "medium",
      confidenceScore: 0.72,
      uncertaintyIndicators: ["Square footage not verified."],
      recommendedNextSteps: ["Collect rent and utility records."],
      disclaimer: "TaxLayer provides planning estimates, not legal or filing advice.",
    });

    expect(report.isValid).toBe(true);
    expect(report.hallucinationRisk).toBe("none");
  });

  it("rejects missing fields and prohibited certainty language", () => {
    const shapeReport = aiValidationEngine.validateRecommendationPayload({
      summary: "Guaranteed savings.",
      confidenceScore: 2,
    });

    expect(shapeReport.isValid).toBe(false);

    const contentReport = aiValidationEngine.validateAgainstGraph(
      "This will save you money with no audit risk.",
      {
        id: "entity",
        type: "term",
        slug: "entity",
        title: "Entity",
        description: "Entity",
        relationships: [],
        metadata: {},
      },
    );

    expect(contentReport.isValid).toBe(false);
    expect(contentReport.hallucinationRisk).toBe("high");
  });
});
