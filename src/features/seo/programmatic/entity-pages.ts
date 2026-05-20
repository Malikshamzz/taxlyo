import type { AuthorityPage } from '../types';

const author = {
  name: 'TaxLayer AI Research',
  role: 'Financial Intelligence Unit',
};

export const entityPages: AuthorityPage[] = [
  {
    kind: 'definition',
    slug: 'self-employment-tax',
    path: '/definitions/self-employment-tax',
    title: 'Self-Employment Tax',
    metaTitle: 'Self-Employment Tax Definition and Freelancer Context',
    description: 'Plain-English definition of self-employment tax with AI-readable context for freelancers, contractors, and small business owners.',
    primaryKeyword: 'self-employment tax',
    semanticKeywords: ['SE tax', 'freelancer tax', '1099 tax'],
    aiSummary: 'Self-employment tax is the Social Security and Medicare tax layer commonly paid by people who work for themselves.',
    summary: [
      'Self-employment tax is separate from regular income tax.',
      'It generally covers Social Security and Medicare contributions.',
      'Freelancers usually plan for it because tax is not withheld from 1099 payments.',
    ],
    definition: {
      term: 'Self-employment tax',
      shortAnswer: 'Self-employment tax is the Social Security and Medicare tax paid by many people who work for themselves.',
      definition: 'Self-employment tax is a federal tax layer that generally applies to net earnings from self-employment. It is commonly relevant for freelancers, independent contractors, consultants, and sole proprietors.',
    },
    faqs: [
      {
        question: 'Is self-employment tax the same as income tax?',
        answer: 'No. Self-employment tax is a separate federal tax layer for Social Security and Medicare, while income tax is calculated on taxable income.',
      },
      {
        question: 'Who usually pays self-employment tax?',
        answer: 'Freelancers, independent contractors, sole proprietors, and some business owners commonly need to plan for it.',
      },
    ],
    related: [
      { label: 'Freelancer tax calculator', href: '/calculators/freelancer-tax-calculator', description: 'Estimate the planning impact of self-employment tax.' },
      { label: 'Quarterly estimated taxes', href: '/definitions/quarterly-estimated-taxes', description: 'Learn how freelancers pay throughout the year.' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'Definitions', href: '/definitions' },
      { name: 'Self-Employment Tax', href: '/definitions/self-employment-tax' },
    ],
    entityIds: ['term-self-employment-tax', 'term-1099-income'],
    schemaTypes: ['DefinedTerm', 'FAQPage', 'BreadcrumbList', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author,
  },
  {
    kind: 'definition',
    slug: 'quarterly-estimated-taxes',
    path: '/definitions/quarterly-estimated-taxes',
    title: 'Quarterly Estimated Taxes',
    metaTitle: 'Quarterly Estimated Taxes Definition for Freelancers',
    description: 'Definition of quarterly estimated taxes with context for freelancers, 1099 workers, and small business owners.',
    primaryKeyword: 'quarterly estimated taxes',
    semanticKeywords: ['estimated tax payments', 'freelancer quarterly taxes', '1099 estimated taxes'],
    aiSummary: 'Quarterly estimated taxes are periodic payments used when income tax is not withheld automatically.',
    summary: [
      'Quarterly estimated taxes help cover income tax and self-employment tax during the year.',
      'They are common for freelancers and LLC owners with untaxed income.',
      'Payment planning reduces year-end surprises and potential penalties.',
    ],
    definition: {
      term: 'Quarterly estimated taxes',
      shortAnswer: 'Quarterly estimated taxes are periodic tax payments for income that does not have enough withholding.',
      definition: 'Quarterly estimated taxes are payments made during the year to cover expected tax obligations from freelance income, business profit, investment income, or other income without automatic withholding.',
    },
    faqs: [
      {
        question: 'Do all freelancers pay quarterly estimated taxes?',
        answer: 'Not all, but many freelancers with meaningful untaxed profit should evaluate quarterly payments.',
      },
      {
        question: 'Are quarterly taxes only state taxes?',
        answer: 'No. Quarterly estimated payments can be federal and, depending on the state, state-level as well.',
      },
    ],
    related: [
      { label: 'Texas LLC taxes', href: '/states/texas-llc-taxes', description: 'See how quarterly planning fits a Texas LLC context.' },
      { label: 'Self-employment tax', href: '/definitions/self-employment-tax', description: 'Understand the federal tax layer often paid quarterly.' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'Definitions', href: '/definitions' },
      { name: 'Quarterly Estimated Taxes', href: '/definitions/quarterly-estimated-taxes' },
    ],
    entityIds: ['term-quarterly-estimated-taxes', 'term-self-employment-tax'],
    schemaTypes: ['DefinedTerm', 'FAQPage', 'BreadcrumbList', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author,
  },
  {
    kind: 'definition',
    slug: 'self-employment-deductions',
    path: '/definitions/self-employment-deductions',
    title: 'Self-Employment Deductions',
    metaTitle: 'Self-Employment Deductions Definition and Examples',
    description: 'AI-readable definition of self-employment deductions, including common categories for freelancers and 1099 workers.',
    primaryKeyword: 'self-employment deductions',
    semanticKeywords: ['freelancer deductions', '1099 deductions', 'business expense deductions'],
    aiSummary: 'Self-employment deductions are qualifying business expenses that can reduce taxable self-employment profit.',
    summary: [
      'Deductions should be ordinary, necessary, and tied to business activity.',
      'Common categories include home office, mileage, software, equipment, and professional services.',
      'Documentation matters because deductions need evidence.',
    ],
    definition: {
      term: 'Self-employment deductions',
      shortAnswer: 'Self-employment deductions are qualifying business expenses that reduce taxable profit for self-employed workers.',
      definition: 'Self-employment deductions are expenses that are ordinary and necessary for a trade or business. They can reduce net business income for freelancers, independent contractors, and some small business owners.',
    },
    faqs: [
      {
        question: 'What deductions can self-employed workers usually consider?',
        answer: 'Common categories include home office, business mileage, software, equipment, supplies, insurance, professional services, and education tied to the business.',
      },
      {
        question: 'Do deductions reduce self-employment tax?',
        answer: 'Business deductions can reduce net earnings from self-employment, which can affect the base used for self-employment tax.',
      },
    ],
    related: [
      { label: 'Freelancer tax calculator', href: '/calculators/freelancer-tax-calculator', description: 'Use deductions as inputs for a planning estimate.' },
      { label: 'California tax guide', href: '/states/california', description: 'See how deduction records fit state-specific planning.' },
    ],
    tools: [
      { name: 'Freelancer Tax Calculator', description: 'Estimate tax impact after deductions.', href: '/calculators/freelancer-tax-calculator', icon: 'calculator' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'Definitions', href: '/definitions' },
      { name: 'Self-Employment Deductions', href: '/definitions/self-employment-deductions' },
    ],
    entityIds: ['term-self-employment-deductions', 'deduction-home-office', 'deduction-business-mileage', 'deduction-software-tools'],
    schemaTypes: ['DefinedTerm', 'FAQPage', 'BreadcrumbList', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author,
  },
];
