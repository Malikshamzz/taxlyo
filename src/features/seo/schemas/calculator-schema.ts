import type { AuthorityPage } from '../types';
import { absoluteUrl } from '../utils/urls';
import type { JsonLdNode } from './schema-renderer';

export function calculatorSchema(page: AuthorityPage): JsonLdNode {
  return {
    '@type': 'WebApplication',
    '@id': `${absoluteUrl(page.path)}#calculator`,
    name: page.title,
    description: page.description,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    url: absoluteUrl(page.path),
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };
}

export function calculatorHowToSchema(page: AuthorityPage): JsonLdNode {
  return {
    '@type': 'HowTo',
    name: `How to use ${page.title}`,
    description: page.aiSummary,
    step: page.summary.map((point, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      text: point,
    })),
  };
}
