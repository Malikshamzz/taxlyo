import type { SeoEntity } from '../types';

export const stateEntities: SeoEntity[] = [
  {
    id: 'state-california',
    kind: 'state',
    name: 'California',
    slug: 'california',
    description: 'California freelancer, LLC, and self-employment tax rules.',
    aliases: ['CA', 'California taxes'],
    relatedEntityIds: ['term-self-employment-tax', 'deduction-home-office'],
  },
  {
    id: 'state-texas',
    kind: 'state',
    name: 'Texas',
    slug: 'texas',
    description: 'Texas entity and franchise tax context for freelancers and LLC owners.',
    aliases: ['TX', 'Texas LLC taxes'],
    relatedEntityIds: ['business-llc', 'term-quarterly-estimated-taxes'],
  },
  {
    id: 'state-florida',
    kind: 'state',
    name: 'Florida',
    slug: 'florida',
    description: 'Florida state tax context for freelancers, remote workers, and small businesses.',
    aliases: ['FL', 'Florida taxes'],
    relatedEntityIds: ['term-1099-income', 'business-sole-proprietorship'],
  },
];
