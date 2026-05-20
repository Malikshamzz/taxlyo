import type { FAQItem } from '@/types/seo';
import type { JsonLdNode } from './schema-renderer';

export function faqSchema(items: FAQItem[]): JsonLdNode | null {
  if (items.length === 0) {
    return null;
  }

  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}
