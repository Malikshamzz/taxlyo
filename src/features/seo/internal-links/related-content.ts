import type { AuthorityPage, SeoInternalLink } from '../types';
import { programmaticSeoPages } from '../programmatic';

export function getRelatedContent(page: AuthorityPage, limit = 4): SeoInternalLink[] {
  const explicitLinks = page.related;
  const semanticLinks = programmaticSeoPages
    .filter((candidate) => candidate.path !== page.path)
    .filter((candidate) => candidate.entityIds.some((entityId) => page.entityIds.includes(entityId)))
    .map((candidate) => ({
      label: candidate.title,
      href: candidate.path,
      description: candidate.description,
      entityIds: candidate.entityIds,
    }));

  const byHref = new Map<string, SeoInternalLink>();
  [...explicitLinks, ...semanticLinks].forEach((link) => byHref.set(link.href, link));

  return [...byHref.values()].slice(0, limit);
}
