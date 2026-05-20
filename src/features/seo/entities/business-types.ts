import type { SeoEntity } from '../types';

export const businessTypeEntities: SeoEntity[] = [
  {
    id: 'business-sole-proprietorship',
    kind: 'business-type',
    name: 'Sole proprietorship',
    slug: 'sole-proprietorship',
    description: 'A default business structure for many freelancers and single-owner businesses.',
    aliases: ['sole proprietor', 'Schedule C business'],
    relatedEntityIds: ['term-self-employment-tax'],
  },
  {
    id: 'business-llc',
    kind: 'business-type',
    name: 'LLC',
    slug: 'llc',
    description: 'A state-formed entity that can affect liability, tax elections, and compliance.',
    aliases: ['limited liability company', 'single-member LLC'],
    relatedEntityIds: ['state-texas', 'term-quarterly-estimated-taxes'],
  },
  {
    id: 'business-s-corp',
    kind: 'business-type',
    name: 'S corporation',
    slug: 's-corp',
    description: 'A tax election that can change how owner compensation and business profit are handled.',
    aliases: ['S corp', 'Subchapter S'],
    relatedEntityIds: ['business-llc'],
  },
];
