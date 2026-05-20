import type { SeoEntity, SeoInternalLink } from '../types';

export function getEntityLink(entity: SeoEntity): SeoInternalLink {
  return {
    label: entity.name,
    href: entity.kind === 'state'
      ? `/states/${entity.slug}`
      : `/definitions/${entity.slug}`,
    description: entity.description,
    entityIds: [entity.id],
  };
}
