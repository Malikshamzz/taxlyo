/**
 * Content Personalization Engine
 * Dynamically adjusts SEO blocks based on user geo-data and intent signals.
 */

export interface PersonalizationContext {
  state?: string;
  intent?: 'filing' | 'calculating' | 'researching';
}

type PersonalizableBlock = {
  metadata?: {
    excludeStates?: string[];
  };
} & Record<string, unknown>;

export class PersonalizationEngine {
  getRelevantBlocks(context: PersonalizationContext, allBlocks: PersonalizableBlock[]) {
    const state = context.state;

    if (state) {
      return allBlocks.filter(b => !b.metadata?.excludeStates?.includes(state));
    }
    return allBlocks;
  }

  getDynamicCTA(intent: string): string {
    switch (intent) {
      case 'filing': return 'File Your Taxes Now';
      case 'calculating': return 'Try Our Free Calculator';
      default: return 'Read Full Guide';
    }
  }
}

export const personalizationEngine = new PersonalizationEngine();
