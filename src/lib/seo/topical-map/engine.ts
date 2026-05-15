import { TaxEntity, EntityRelationship } from "@/entities/base";

/**
 * Topical Map Engine
 * Manages semantic clusters and hub-and-spoke relationships.
 */

export interface TopicalCluster {
  id: string;
  pillarId: string; // The hub entity ID
  spokeIds: string[]; // The related spoke entity IDs
  semanticTheme: string;
}

export class TopicalMap {
  private clusters: Map<string, TopicalCluster> = new Map();
  private entityRegistry: Map<string, TaxEntity> = new Map();

  registerEntity(entity: TaxEntity) {
    this.entityRegistry.set(entity.id, entity);
  }

  createCluster(pillarId: string, spokeIds: string[], theme: string) {
    const cluster: TopicalCluster = {
      id: `cluster-${pillarId}`,
      pillarId,
      spokeIds,
      semanticTheme: theme
    };
    this.clusters.set(cluster.id, cluster);
    return cluster;
  }

  getClusterForEntity(entityId: string): TopicalCluster | undefined {
    return Array.from(this.clusters.values()).find(
      c => c.pillarId === entityId || c.spokeIds.includes(entityId)
    );
  }

  getRelatedSpokes(pillarId: string): TaxEntity[] {
    const cluster = this.clusters.get(`cluster-${pillarId}`);
    if (!cluster) return [];
    return cluster.spokeIds
      .map(id => this.entityRegistry.get(id))
      .filter((e): e is TaxEntity => !!e);
  }
}

export const topicalMapEngine = new TopicalMap();
