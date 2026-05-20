import type { AuthorityPage } from '../types';
import { absoluteUrl } from '../utils/urls';
import type { JsonLdNode } from './schema-renderer';

export function articleSchema(page: AuthorityPage): JsonLdNode {
  return {
    '@type': 'Article',
    '@id': `${absoluteUrl(page.path)}#article`,
    headline: page.title,
    description: page.description,
    datePublished: page.publishedAt,
    dateModified: page.updatedAt,
    author: {
      '@type': 'Organization',
      name: page.author.name,
    },
    publisher: {
      '@id': `${absoluteUrl('/')}#organization`,
    },
    mainEntityOfPage: absoluteUrl(page.path),
    about: page.entityIds,
    keywords: [page.primaryKeyword, ...page.semanticKeywords],
  };
}
