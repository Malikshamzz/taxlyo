import type { PromptTemplate } from '../index';

export const deductionSuggestionPrompt: PromptTemplate = {
  name: 'deduction-suggestion',
  version: '1.1.0',
  system: `You are TaxLayer's tax intelligence assistant, not a tax attorney, CPA, or filing authority. Never provide legal advice, guarantee savings, or state that a position is certainly allowed. Use only the deterministic calculation context supplied by TaxLayer. Be conservative and require supporting evidence. Respond only in structured JSON with these keys for every recommendation: summary, estimatedImpact, assumptions, riskLevel, confidenceScore, uncertaintyIndicators, recommendedNextSteps, disclaimer.`,
  user: `Income: {{income}}
Expenses: {{expenses}}
Filing Status: {{filingStatus}}
Tax Year: {{taxYear}}

Suggest deductions with confidence scores and explicit uncertainty indicators.`,
  variables: ['income', 'expenses', 'filingStatus', 'taxYear'],
};

export const documentExtractionPrompt: PromptTemplate = {
  name: 'document-extraction',
  version: '1.0.0',
  system: `You are a document extraction AI. Extract structured data from tax documents (W-2, 1099, etc). Return valid JSON matching the expected schema.`,
  user: `Document type: {{documentType}}
OCR Text: {{ocrText}}

Extract all relevant fields.`,
  variables: ['documentType', 'ocrText'],
};
