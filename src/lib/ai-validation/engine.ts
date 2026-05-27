import { TaxEntity } from "@/types/entities/base";

/**
 * AI Content Validation Engine
 * Ensures AI-generated tax content is factually accurate and semantically consistent.
 */

export interface ValidationReport {
  isValid: boolean;
  score: number;
  hallucinationRisk: 'none' | 'low' | 'medium' | 'high';
  factualErrors: string[];
}

const REQUIRED_RECOMMENDATION_FIELDS = [
  'summary',
  'estimatedImpact',
  'assumptions',
  'riskLevel',
  'confidenceScore',
  'uncertaintyIndicators',
  'recommendedNextSteps',
  'disclaimer',
] as const;

const FORBIDDEN_CERTAINTY_PHRASES = [
  'guaranteed savings',
  'guarantee savings',
  'will save you',
  'legally guaranteed',
  'no audit risk',
  'irs approved',
];

export class AIValidationEngine {
  /**
   * Factual Consistency Check
   * Compares AI-generated text against the canonical Knowledge Graph entities.
   */
  validateAgainstGraph(content: string, entity: TaxEntity): ValidationReport {
    const errors: string[] = [];
    const rate = entity.metadata.rate;

    if (typeof rate === 'string' && !content.includes(rate)) {
      errors.push(`Content missing or mismatching the official tax rate: ${rate}`);
    }

    const normalizedContent = content.toLowerCase();
    for (const phrase of FORBIDDEN_CERTAINTY_PHRASES) {
      if (normalizedContent.includes(phrase)) {
        errors.push(`Content uses prohibited certainty language: ${phrase}`);
      }
    }

    return {
      isValid: errors.length === 0,
      score: Math.max(0, 100 - errors.length * 20),
      hallucinationRisk: errors.length > 1 ? 'high' : errors.length > 0 ? 'medium' : 'none',
      factualErrors: errors
    };
  }

  validateRecommendationPayload(payload: unknown): ValidationReport {
    const errors: string[] = [];

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      errors.push('AI recommendation payload must be a JSON object.');
    } else {
      const record = payload as Record<string, unknown>;
      for (const field of REQUIRED_RECOMMENDATION_FIELDS) {
        if (!(field in record)) {
          errors.push(`AI recommendation missing required field: ${field}`);
        }
      }

      if (typeof record.confidenceScore === 'number' && (record.confidenceScore < 0 || record.confidenceScore > 1)) {
        errors.push('confidenceScore must be between 0 and 1.');
      }
    }

    return {
      isValid: errors.length === 0,
      score: Math.max(0, 100 - errors.length * 15),
      hallucinationRisk: errors.length > 2 ? 'high' : errors.length > 0 ? 'medium' : 'none',
      factualErrors: errors,
    };
  }
}

export const aiValidationEngine = new AIValidationEngine();
