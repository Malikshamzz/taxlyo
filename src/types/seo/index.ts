export type SEOBlockType = 
  | 'hero'
  | 'summary'
  | 'definition'
  | 'glossary'
  | 'tools'
  | 'faq'
  | 'comparison'
  | 'cta'
  | 'internal-links'
  | 'takeaway'
  | 'stats'
  | 'warning'
  | 'quote'
  | 'guides'
  | 'table'
  | 'calculator'
  | 'citations'
  | 'author'
  | 'summary'
  | 'related-content';

export interface SEOBlock {
  id: string;
  type: SEOBlockType;
  content: Record<string, unknown>;
}

export interface FAQItem {
  question: string;
  answer: string;
}

export interface SEOArticle {
  title: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  canonicalUrl?: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  category: string;
  author: {
    name: string;
    role: string;
    image?: string;
  };
  publishDate: string;
  updatedDate: string;
  blocks: SEOBlock[];
  schema: {
    faq?: FAQItem[];
    article?: boolean;
    breadcrumb?: { name: string; item: string }[];
  };
}
