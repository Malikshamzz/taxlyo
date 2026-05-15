/**
 * SEO Defense System
 * Protects authority clusters from internal cannibalization and thin-content risks.
 */

export interface DefenseReport {
  issue: 'cannibalization' | 'thin_content' | 'semantic_overlap';
  conflictingSlugs: string[];
  severity: 'low' | 'medium' | 'high';
  recommendation: 'merge' | 'de-optimize' | 'canonicalize';
}

export class SEODefense {
  detectCannibalization(keyword: string, rankingSlugs: string[]): DefenseReport | null {
    if (rankingSlugs.length > 1) {
      return {
        issue: 'cannibalization',
        conflictingSlugs: rankingSlugs,
        severity: 'high',
        recommendation: 'canonicalize'
      };
    }
    return null;
  }
}

export const seoDefense = new SEODefense();
