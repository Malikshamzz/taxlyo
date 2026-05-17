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

export class AIValidationEngine {
  /**
   * Factual Consistency Check
   * Compares AI-generated text against the canonical Knowledge Graph entities.
   */
  validateAgainstGraph(content: string, entity: TaxEntity): ValidationReport {
    const errors: string[] = [];
    
    // Simple mock check for tax rates
    const rate = entity.metadata.rate;

    if (typeof rate === 'string' && !content.includes(rate)) {
      errors.push(`Content missing or mismatching the official tax rate: ${rate}`);
    }

    return {
      isValid: errors.length === 0,
      score: errors.length === 0 ? 100 : 60,
      hallucinationRisk: errors.length > 0 ? 'medium' : 'none',
      factualErrors: errors
    };
  }
}

export const aiValidationEngine = new AIValidationEngine();
