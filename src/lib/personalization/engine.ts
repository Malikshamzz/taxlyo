/**
 * Content Personalization Engine
 * Dynamically adjusts SEO blocks based on user geo-data and intent signals.
 */

export interface PersonalizationContext {
  state?: string;
  intent?: 'filing' | 'calculating' | 'researching';
}

export class PersonalizationEngine {
  getRelevantBlocks(context: PersonalizationContext, allBlocks: any[]) {
    if (context.state) {
      return allBlocks.filter(b => !b.metadata?.excludeStates?.includes(context.state));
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
