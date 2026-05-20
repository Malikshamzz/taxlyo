import type { AuthorityPage } from '../types';
import { absoluteUrl } from '../utils/urls';
import type { JsonLdNode } from './schema-renderer';

export function definitionSchema(page: AuthorityPage): JsonLdNode | null {
  if (!page.definition) {
    return null;
  }

  return {
    '@type': 'DefinedTerm',
    '@id': `${absoluteUrl(page.path)}#defined-term`,
    name: page.definition.term,
    description: page.definition.shortAnswer,
    termCode: page.slug,
    inDefinedTermSet: absoluteUrl('/definitions'),
    url: absoluteUrl(page.path),
  };
}
