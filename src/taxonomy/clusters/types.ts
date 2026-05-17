import { EntityType } from "@/types/entities/base";

export interface ClusterMetadata {
  id: string;
  name: string;
  slug: string;
  description: string;
  primaryEntityType: EntityType;
  keywords: string[];
  searchIntent: 'informational' | 'commercial' | 'transactional';
}

export interface ClusterHierarchy {
  parentId?: string;
  childrenIds: string[];
}
