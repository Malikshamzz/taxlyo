/**
 * AI module — Isolated AI/ML infrastructure.
 *
 * Architecture:
 *   ai/prompts/   → Prompt templates (versioned, testable)
 *   ai/chains/    → LLM chain definitions (multi-step reasoning)
 *   ai/agents/    → Autonomous agent definitions
 *
 * Future integrations:
 *   - OpenAI / Anthropic for deduction suggestions
 *   - Document OCR + extraction
 *   - Tax code Q&A chatbot
 *   - Anomaly detection on returns
 */

export interface PromptTemplate {
  name: string;
  version: string;
  system: string;
  user: string;
  variables: string[];
}

export interface AIResponse<T = string> {
  result: T;
  model: string;
  tokens: { input: number; output: number };
  latencyMs: number;
}

export interface AIConfig {
  provider: 'openai' | 'anthropic' | 'google';
  model: string;
  temperature: number;
  maxTokens: number;
}

export const defaultAIConfig: AIConfig = {
  provider: 'openai',
  model: 'gpt-4o',
  temperature: 0.2,
  maxTokens: 4096,
};
