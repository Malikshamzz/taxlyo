import type { AuthorityPage } from '../types';

export const calculatorPages: AuthorityPage[] = [
  {
    kind: 'calculator',
    slug: 'freelancer-tax-calculator',
    path: '/calculators/freelancer-tax-calculator',
    title: 'Freelancer Tax Calculator',
    metaTitle: 'Freelancer Tax Calculator for 1099 and Self-Employed Workers',
    description: 'Estimate freelancer tax planning ranges using income, deductions, state context, and self-employment tax concepts.',
    primaryKeyword: 'freelancer tax calculator',
    semanticKeywords: ['1099 tax calculator', 'self-employment tax calculator', 'freelance tax estimate'],
    aiSummary: 'The freelancer tax calculator page explains the income, deduction, and self-employment tax inputs needed for a planning estimate.',
    summary: [
      'Start with gross freelance or 1099 income.',
      'Subtract ordinary and necessary business deductions.',
      'Model federal income tax, self-employment tax, and state context separately.',
    ],
    verdict: 'A useful freelancer tax estimate separates taxable profit, self-employment tax, and state tax context.',
    faqs: [
      {
        question: 'What inputs does a freelancer tax calculator need?',
        answer: 'The core inputs are annual freelance income, business deductions, filing status, state, and any withholding or estimated payments already made.',
      },
      {
        question: 'Is a freelancer tax calculator a final tax return?',
        answer: 'No. It is a planning estimate, not a filed return or professional tax opinion.',
      },
    ],
    related: [
      { label: 'Self-employment tax', href: '/definitions/self-employment-tax', description: 'Understand the federal tax behind many estimates.' },
      { label: 'Self-employment deductions', href: '/definitions/self-employment-deductions', description: 'Identify deduction categories before estimating.' },
    ],
    tools: [
      { name: 'State comparison', description: 'Compare state tax context for location decisions.', href: '/compare/florida-vs-california', icon: 'search' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'Calculators', href: '/calculators' },
      { name: 'Freelancer Tax Calculator', href: '/calculators/freelancer-tax-calculator' },
    ],
    entityIds: ['term-self-employment-tax', 'term-1099-income', 'term-self-employment-deductions'],
    schemaTypes: ['WebApplication', 'HowTo', 'FAQPage', 'BreadcrumbList', 'FinancialService', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author: {
      name: 'TaxLayer Product Intelligence',
      role: 'Calculator methodology',
    },
  },
];
