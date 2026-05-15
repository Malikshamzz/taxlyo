import { InternalLinksBlock } from "@/components/seo/blocks/internal-links-block";

/**
 * Internal Linking Engine
 * Programmatically generates related content links based on entities
 */

interface Entity {
  id: string;
  label: string;
  slug: string;
  type: 'glossary' | 'state' | 'guide' | 'tool';
}

const ENTITY_DATABASE: Entity[] = [
  { id: '1', label: 'Self-Employment Tax', slug: 'self-employment-tax', type: 'glossary' },
  { id: '2', label: 'California Tax Guide', slug: 'california', type: 'state' },
  { id: '3', label: '1099 Deduction Finder', slug: '1099-deductions', type: 'tool' },
  { id: '4', label: 'Quarterly Tax Calculator', slug: 'quarterly-calculator', type: 'tool' },
];

export const getRelatedEntities = (currentSlug: string, limit: number = 4) => {
  return ENTITY_DATABASE
    .filter(e => e.slug !== currentSlug)
    .slice(0, limit)
    .map(e => ({
      label: e.label,
      href: `/${e.type === 'glossary' ? 'glossary' : e.type + 's'}/${e.slug}`,
      description: `Learn more about ${e.label}`
    }));
};

export const generateInternalLinkBlock = (currentSlug: string) => {
  const links = getRelatedEntities(currentSlug);
  return {
    title: "Explore Related Tax Intelligence",
    links
  };
};
