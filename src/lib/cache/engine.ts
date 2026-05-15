/**
 * Multi-Layer Caching Strategy
 * Manages ISR, Edge, and Semantic cache invalidation for the authority layer.
 */

export interface CacheTag {
  key: string;
  value: string;
}

export class CacheManager {
  /**
   * Semantic Invalidation
   * When an entity (e.g., "California Tax Rate") changes, we invalidate all tagged routes.
   */
  invalidateByEntity(entityId: string) {
    const tag = `entity:${entityId}`;
    console.log(`[Cache] Invalidating all routes with tag: ${tag}`);
    // In production, this would call revalidateTag(tag) for Next.js ISR.
  }

  getCacheHeaders() {
    return {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    };
  }
}

export const cacheManager = new CacheManager();
