/**
 * Search Console Intelligence
 * Analyzes GSC data to find CTR and impression opportunities.
 */

export interface QueryCluster {
  mainKeyword: string;
  relatedQueries: string[];
  totalImpressions: number;
  avgCTR: number;
}

export class SearchConsoleIntelligence {
  findCTROpportunities(queries: QueryCluster[]): QueryCluster[] {
    // Return queries with high impressions but low CTR (below 2%)
    return queries.filter(q => q.totalImpressions > 1000 && q.avgCTR < 0.02);
  }

  detectNewSemanticKeywords(existingKeywords: string[], gscKeywords: string[]): string[] {
    return gscKeywords.filter(k => !existingKeywords.includes(k));
  }
}

export const searchConsoleIntelligence = new SearchConsoleIntelligence();
