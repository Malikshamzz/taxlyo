import { TaxEntity } from "@/types/entities/base";
import { topicalMapEngine } from "../topical-map/engine";

/**
 * Semantic Internal Linking Engine
 * Calculates authority distribution and suggests high-relevance internal links.
 */

export interface InternalLinkSuggestion {
  text: string;
  href: string;
  relevance: number;
  type: 'pillar' | 'cluster' | 'related_entity';
}

export function suggestInternalLinks(currentEntity: TaxEntity): InternalLinkSuggestion[] {
  const suggestions: InternalLinkSuggestion[] = [];
  const cluster = topicalMapEngine.getClusterForEntity(currentEntity.id);

  if (cluster) {
    // 1. Link back to Pillar if current is a Spoke
    if (currentEntity.id !== cluster.pillarId) {
      // Find the pillar entity in registry (mocked here or fetched via service)
      suggestions.push({
        text: `Back to ${cluster.semanticTheme} Hub`,
        href: `/hubs/${cluster.pillarId}`, // Simplified slug logic
        relevance: 1.0,
        type: 'pillar'
      });
    }

    // 2. Link to sibling spokes in the same cluster
    const siblings = cluster.spokeIds
      .filter(id => id !== currentEntity.id)
      .slice(0, 3); // Top 3 siblings
    
    // In production, we'd fetch titles/slugs for these IDs
    siblings.forEach(id => {
      suggestions.push({
        text: `Explore ${id} guide`,
        href: `/guides/${id}`,
        relevance: 0.8,
        type: 'cluster'
      });
    });
  }

  // 3. Link via explicit relationships
  currentEntity.relationships.forEach(rel => {
    suggestions.push({
      text: `Learn more about ${rel.targetId}`,
      href: `/glossary/${rel.targetId}`,
      relevance: rel.strength,
      type: 'related_entity'
    });
  });

  return suggestions.sort((a, b) => b.relevance - a.relevance);
}
