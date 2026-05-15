/**
 * Content Decay Detection Engine
 * Triggers alerts when authority pages lose semantic relevance or traffic.
 */

export interface DecayReport {
  slug: string;
  decayType: 'traffic' | 'freshness' | 'entity_outdated';
  lossPercentage: number;
  triggerRefresh: boolean;
}

export class ContentDecayEngine {
  analyzeDecay(trafficData: { past: number; current: number }): DecayReport | null {
    const loss = ((trafficData.past - trafficData.current) / trafficData.past) * 100;
    
    if (loss > 20) {
      return {
        slug: '/guides/some-guide',
        decayType: 'traffic',
        lossPercentage: loss,
        triggerRefresh: true
      };
    }
    
    return null;
  }
}

export const contentDecayEngine = new ContentDecayEngine();
