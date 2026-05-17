export type EntityType = 
  | 'term' 
  | 'state' 
  | 'deduction' 
  | 'form' 
  | 'calculator' 
  | 'guide' 
  | 'cluster';

export interface EntityRelationship {
  targetId: string;
  type: 'parent' | 'child' | 'sibling' | 'calculator_for' | 'deduction_for' | 'term_in';
  strength: number; // 0-1 for semantic relevance
}

export interface TaxEntity {
  id: string;
  type: EntityType;
  slug: string;
  title: string;
  description: string;
  relationships: EntityRelationship[];
  metadata: Record<string, unknown>;
}
