import { TaxEntity } from "@/types/entities/base";

export interface GraphNode {
  id: string;
  entity: TaxEntity;
  neighbors: Map<string, GraphEdge>;
}

export interface GraphEdge {
  targetId: string;
  relationshipType: string;
  weight: number; // 0.0 to 1.0 semantic relevance
}

export class KnowledgeGraph {
  private nodes: Map<string, GraphNode> = new Map();

  addEntity(entity: TaxEntity) {
    if (!this.nodes.has(entity.id)) {
      this.nodes.set(entity.id, {
        id: entity.id,
        entity,
        neighbors: new Map()
      });
    }
  }

  connect(sourceId: string, targetId: string, relationship: string, weight: number = 0.5) {
    const source = this.nodes.get(sourceId);
    if (source) {
      source.neighbors.set(targetId, { targetId, relationshipType: relationship, weight });
    }
  }

  getNeighbors(entityId: string): GraphEdge[] {
    return Array.from(this.nodes.get(entityId)?.neighbors.values() || []);
  }

  /**
   * Semantic Neighbor Discovery
   * Finds entities that are semantically related even if not directly connected.
   */
  discoverSemanticNeighbors(entityId: string, depth: number = 2): Set<string> {
    const results = new Set<string>();
    const traverse = (currentId: string, currentDepth: number) => {
      if (currentDepth > depth) return;
      const node = this.nodes.get(currentId);
      if (node) {
        node.neighbors.forEach((edge, id) => {
          results.add(id);
          traverse(id, currentDepth + 1);
        });
      }
    };
    traverse(entityId, 1);
    results.delete(entityId);
    return results;
  }
}

export const knowledgeGraph = new KnowledgeGraph();
