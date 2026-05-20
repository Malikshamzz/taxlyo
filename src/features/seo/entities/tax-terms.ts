import type { SeoEntity } from '../types';

export const taxTermEntities: SeoEntity[] = [
  {
    id: 'term-self-employment-tax',
    kind: 'tax-term',
    name: 'Self-employment tax',
    slug: 'self-employment-tax',
    description: 'Social Security and Medicare tax paid by people who work for themselves.',
    aliases: ['SE tax', 'freelancer FICA'],
    relatedEntityIds: ['term-quarterly-estimated-taxes', 'term-1099-income'],
  },
  {
    id: 'term-quarterly-estimated-taxes',
    kind: 'tax-term',
    name: 'Quarterly estimated taxes',
    slug: 'quarterly-estimated-taxes',
    description: 'Periodic tax payments used by freelancers and business owners without withholding.',
    aliases: ['estimated tax payments', 'quarterlies'],
    relatedEntityIds: ['term-self-employment-tax'],
  },
  {
    id: 'term-1099-income',
    kind: 'tax-term',
    name: '1099 income',
    slug: '1099-income',
    description: 'Non-employee income commonly reported to independent contractors.',
    aliases: ['contractor income', 'freelance income'],
    relatedEntityIds: ['term-self-employment-tax'],
  },
  {
    id: 'term-self-employment-deductions',
    kind: 'tax-term',
    name: 'Self-employment deductions',
    slug: 'self-employment-deductions',
    description: 'Ordinary and necessary business expenses that can reduce self-employment taxable income.',
    aliases: ['freelancer deductions', '1099 deductions'],
    relatedEntityIds: ['deduction-home-office', 'deduction-business-mileage'],
  },
];
