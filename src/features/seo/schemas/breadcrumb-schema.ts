import type { SeoBreadcrumb } from '../types';
import { absoluteUrl } from '../utils/urls';
import type { JsonLdNode } from './schema-renderer';

export function breadcrumbSchema(items: SeoBreadcrumb[]): JsonLdNode {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.href),
    })),
  };
}
