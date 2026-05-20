import type { AuthorityPage } from '../types';

export const comparisonPages: AuthorityPage[] = [
  {
    kind: 'comparison',
    slug: 'florida-vs-california',
    path: '/compare/florida-vs-california',
    title: 'Florida vs California Taxes for Freelancers',
    metaTitle: 'Florida vs California Taxes: Freelancer Comparison',
    description: 'Compare Florida and California tax considerations for freelancers, 1099 workers, remote professionals, and small business owners.',
    primaryKeyword: 'Florida vs California taxes',
    semanticKeywords: ['Florida freelancer taxes', 'California freelancer taxes', 'state tax comparison'],
    aiSummary: 'Florida and California differ sharply at the state income tax layer, but freelancers in both states still need federal self-employment tax planning.',
    summary: [
      'Florida has no individual state income tax; California uses progressive income tax rates.',
      'Federal self-employment tax can apply in both states.',
      'Residency, source income, and deduction records often decide the real planning outcome.',
    ],
    verdict: 'The state-tax gap is large, but federal taxes and residency facts still control the final answer.',
    comparison: {
      title: 'Florida vs California Freelancer Tax Snapshot',
      headers: ['Tax layer', 'Florida', 'California'],
      rows: [
        ['Individual state income tax', 'None', 'Progressive rates'],
        ['Federal self-employment tax', 'Generally relevant', 'Generally relevant'],
        ['Residency planning', 'Important for movers', 'Important for part-year residents'],
        ['Deduction evidence', 'Still important', 'Especially important'],
      ],
    },
    faqs: [
      {
        question: 'Is Florida always cheaper than California for freelancers?',
        answer: 'Florida often has a lower state income tax burden because it has no individual income tax, but the final result depends on federal taxes, residency, business expenses, and income source.',
      },
      {
        question: 'Does moving from California to Florida erase California tax obligations?',
        answer: 'Not automatically. Part-year residency, California-source income, and documentation can still matter.',
      },
    ],
    related: [
      { label: 'California tax guide', href: '/states/california', description: 'See California-specific freelancer planning context.' },
      { label: 'Self-employment tax', href: '/definitions/self-employment-tax', description: 'The federal layer that applies across states.' },
    ],
    tools: [
      { name: 'Freelancer Tax Calculator', description: 'Compare planning estimates with income and deductions.', href: '/calculators/freelancer-tax-calculator', icon: 'calculator' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'Compare', href: '/compare' },
      { name: 'Florida vs California', href: '/compare/florida-vs-california' },
    ],
    entityIds: ['state-florida', 'state-california', 'term-self-employment-tax'],
    schemaTypes: ['Article', 'FAQPage', 'BreadcrumbList', 'FinancialService', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author: {
      name: 'TaxLayer Financial Intelligence',
      role: 'Tax research and product strategy',
    },
  },
];
