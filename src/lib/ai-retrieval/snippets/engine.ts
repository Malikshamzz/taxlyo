/**
 * AI Retrieval Snippet Engine
 * Optimizes content fragments for Google AI Overviews and LLM context windows.
 */

interface Snippet {
  id: string;
  entityId: string;
  intent: 'definition' | 'process' | 'comparison';
  rawText: string;
  optimizedText: string;
  confidence: number;
}

export function createSemanticSnippet(
  entityName: string, 
  content: string, 
  intent: 'definition' | 'process' | 'comparison'
): string {
  // In production, this might call an LLM to summarize/refine.
  // For now, it applies semantic structural patterns.
  
  switch (intent) {
    case 'definition':
      return `${entityName} is defined as ${content.trim().charAt(0).toLowerCase() + content.trim().slice(1)}`;
    case 'process':
      return `To complete ${entityName}: ${content}`;
    case 'comparison':
      return `When comparing ${entityName}, the primary difference is ${content}`;
    default:
      return content;
  }
}

export function wrapForAI(content: string, entity: string): string {
  return `
<!-- AI_RETRIEVAL_START: ${entity} -->
${content}
<!-- AI_RETRIEVAL_END: ${entity} -->
  `.trim();
}
