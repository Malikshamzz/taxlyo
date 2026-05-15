/**
 * Search Intent Engine
 * Maps topical clusters and entities to user search psychology.
 */

export type SearchIntentType = 'informational' | 'navigational' | 'transactional' | 'commercial';

interface IntentMap {
  intent: SearchIntentType;
  ctaType: 'guide' | 'tool' | 'signup' | 'comparison';
  signalKeywords: string[];
}

const INTENT_REGISTRY: IntentMap[] = [
  {
    intent: 'informational',
    ctaType: 'guide',
    signalKeywords: ['how to', 'what is', 'guide', 'explanation']
  },
  {
    intent: 'transactional',
    ctaType: 'tool',
    signalKeywords: ['calculator', 'file', 'pay', 'submit']
  },
  {
    intent: 'commercial',
    ctaType: 'comparison',
    signalKeywords: ['vs', 'best', 'review', 'compare']
  }
];

export function detectSearchIntent(title: string): SearchIntentType {
  const lowercaseTitle = title.toLowerCase();
  
  for (const mapping of INTENT_REGISTRY) {
    if (mapping.signalKeywords.some(keyword => lowercaseTitle.includes(keyword))) {
      return mapping.intent;
    }
  }
  
  return 'informational'; // Default intent
}

export function getRecommendedCTA(intent: SearchIntentType): string {
  const mapping = INTENT_REGISTRY.find(m => m.intent === intent);
  return mapping?.ctaType || 'guide';
}
