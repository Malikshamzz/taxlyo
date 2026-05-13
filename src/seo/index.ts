/**
 * SEO module — Top-level SEO infrastructure.
 *
 * Architecture:
 *   seo/schemas/    → JSON-LD structured data builders
 *   seo/generators/ → Metadata, sitemap, OG image generators
 *
 * Separate from content/seo/ which holds static SEO data.
 * This module holds the logic and generators.
 */

export { generatePageMetadata, mergeMetadata } from './generators/metadata';
export { getOrganizationJsonLd, getBreadcrumbJsonLd, getFaqJsonLd } from './schemas/json-ld';
