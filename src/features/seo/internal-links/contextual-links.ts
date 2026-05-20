import type { AuthorityPage, SeoInternalLink } from '../types';
import { getSeoEntities } from '../entities';

export function getContextualLinks(page: AuthorityPage): SeoInternalLink[] {
  return getSeoEntities(page.entityIds).map((entity) => ({
    label: entity.name,
    href: entity.kind === 'state'
      ? `/states/${entity.slug}`
      : `/definitions/${entity.slug}`,
    description: entity.description,
    entityIds: [entity.id],
  }));
}
