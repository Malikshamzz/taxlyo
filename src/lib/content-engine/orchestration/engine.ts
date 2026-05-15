/**
 * Content Engine Orchestration
 * Manages the generation and canonicalization of programmatic SEO pages.
 */

export interface CanonicalMapping {
  originalSlug: string;
  canonicalSlug: string;
  isCanonical: boolean;
}

export function resolveCanonicalUrl(slug: string, mappings: CanonicalMapping[]): string {
  const match = mappings.find(m => m.originalSlug === slug);
  return match ? match.canonicalSlug : slug;
}

export function buildClusterSlug(pillar: string, spoke: string): string {
  return `/${pillar}/${spoke}`.toLowerCase().replace(/\s+/g, '-');
}
