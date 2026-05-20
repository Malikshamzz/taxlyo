import type { FAQItem, SEOBlock } from '@/types/seo';

export type SeoPageKind =
  | 'blog'
  | 'guide'
  | 'state'
  | 'comparison'
  | 'calculator'
  | 'definition'
  | 'entity';

export type SeoEntityKind =
  | 'state'
  | 'tax-term'
  | 'business-type'
  | 'deduction';

export interface SeoEntity {
  id: string;
  kind: SeoEntityKind;
  name: string;
  slug: string;
  description: string;
  aliases?: string[];
  relatedEntityIds?: string[];
  sameAs?: string[];
}

export interface SeoBreadcrumb {
  name: string;
  href: string;
}

export interface SeoInternalLink {
  label: string;
  href: string;
  description?: string;
  entityIds?: string[];
}

export interface SeoToolLink {
  name: string;
  description: string;
  href: string;
  icon?: 'calculator' | 'search' | 'list';
}

export interface SeoStat {
  label: string;
  value: string;
  description: string;
}

export interface SeoComparisonTable {
  title: string;
  headers: string[];
  rows: string[][];
  highlightIndex?: number;
}

export interface SeoDefinition {
  term: string;
  shortAnswer: string;
  definition: string;
}

export interface AuthorityPage {
  kind: SeoPageKind;
  slug: string;
  path: string;
  title: string;
  metaTitle: string;
  description: string;
  primaryKeyword: string;
  semanticKeywords: string[];
  aiSummary: string;
  summary: string[];
  verdict?: string;
  definition?: SeoDefinition;
  comparison?: SeoComparisonTable;
  stats?: SeoStat[];
  faqs: FAQItem[];
  related: SeoInternalLink[];
  tools?: SeoToolLink[];
  breadcrumbs: SeoBreadcrumb[];
  entityIds: string[];
  schemaTypes: string[];
  publishedAt: string;
  updatedAt: string;
  author: {
    name: string;
    role: string;
  };
  blocks?: SEOBlock[];
  robots?: {
    index: boolean;
    follow: boolean;
  };
}
