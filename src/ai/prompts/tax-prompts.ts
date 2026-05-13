import type { PromptTemplate } from '../index';

export const deductionSuggestionPrompt: PromptTemplate = {
  name: 'deduction-suggestion',
  version: '1.0.0',
  system: `You are a tax advisor AI. Given a user's income and expense data, suggest applicable tax deductions. Be conservative — only suggest deductions with strong supporting evidence. Respond in structured JSON.`,
  user: `Income: {{income}}
Expenses: {{expenses}}
Filing Status: {{filingStatus}}
Tax Year: {{taxYear}}

Suggest deductions with confidence scores.`,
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
