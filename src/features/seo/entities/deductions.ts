import type { SeoEntity } from '../types';

export const deductionEntities: SeoEntity[] = [
  {
    id: 'deduction-home-office',
    kind: 'deduction',
    name: 'Home office deduction',
    slug: 'home-office-deduction',
    description: 'A deduction for qualifying business use of a home workspace.',
    aliases: ['home workspace deduction'],
    relatedEntityIds: ['term-self-employment-deductions'],
  },
  {
    id: 'deduction-business-mileage',
    kind: 'deduction',
    name: 'Business mileage deduction',
    slug: 'business-mileage-deduction',
    description: 'A deduction for qualifying business use of a vehicle.',
    aliases: ['mileage write-off', 'vehicle deduction'],
    relatedEntityIds: ['term-self-employment-deductions'],
  },
  {
    id: 'deduction-software-tools',
    kind: 'deduction',
    name: 'Software and tools deduction',
    slug: 'software-tools-deduction',
    description: 'A deduction category for business software, subscriptions, and professional tools.',
    aliases: ['software write-off', 'business tools deduction'],
    relatedEntityIds: ['term-self-employment-deductions'],
  },
];
