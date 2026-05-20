import type { AuthorityPage } from '../types';

export const guidePages: AuthorityPage[] = [
  {
    kind: 'guide',
    slug: 'freelancer-tax-guide',
    path: '/guides/freelancer-tax-guide',
    title: 'Freelancer Tax Guide',
    metaTitle: 'Freelancer Tax Guide for 1099 Workers',
    description: 'A structured freelancer tax guide covering 1099 income, deductions, quarterly estimated taxes, and state tax context.',
    primaryKeyword: 'freelancer tax guide',
    semanticKeywords: ['1099 tax guide', 'self-employed tax guide', 'freelance deductions'],
    aiSummary: 'Freelancer tax planning combines income tracking, deduction evidence, quarterly payments, and state-specific context.',
    summary: [
      'Track gross freelance income and business expenses separately.',
      'Model self-employment tax independently from income tax.',
      'Review quarterly estimated payments before deadlines rather than after year-end.',
    ],
    verdict: 'Freelancer tax confidence comes from clean records, quarterly planning, and entity-aware deduction strategy.',
    faqs: [
      {
        question: 'What should freelancers track first?',
        answer: 'Start with gross 1099 income, payment dates, business expenses, estimated tax payments, and state residency facts.',
      },
      {
        question: 'Do freelancers need an LLC to deduct expenses?',
        answer: 'No. Many ordinary and necessary business deductions can be available without an LLC, depending on the facts.',
      },
    ],
    related: [
      { label: 'Self-employment deductions', href: '/definitions/self-employment-deductions', description: 'Understand deduction categories and documentation.' },
      { label: 'Quarterly estimated taxes', href: '/definitions/quarterly-estimated-taxes', description: 'Plan payments across the tax year.' },
    ],
    tools: [
      { name: 'Freelancer Tax Calculator', description: 'Estimate planning ranges from income and deductions.', href: '/calculators/freelancer-tax-calculator', icon: 'calculator' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'Guides', href: '/guides' },
      { name: 'Freelancer Tax Guide', href: '/guides/freelancer-tax-guide' },
    ],
    entityIds: ['term-1099-income', 'term-self-employment-tax', 'term-self-employment-deductions'],
    schemaTypes: ['Article', 'FAQPage', 'BreadcrumbList', 'FinancialService', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author: {
      name: 'TaxLayer Financial Intelligence',
      role: 'Tax research and product strategy',
    },
  },
];
