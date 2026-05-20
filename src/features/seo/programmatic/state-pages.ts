import type { AuthorityPage } from '../types';

const author = {
  name: 'TaxLayer Financial Intelligence',
  role: 'Tax research and product strategy',
};

export const statePages: AuthorityPage[] = [
  {
    kind: 'state',
    slug: 'california',
    path: '/states/california',
    title: 'California Tax Guide for Freelancers',
    metaTitle: 'California Tax Guide for Freelancers and 1099 Workers',
    description: 'California tax guide for freelancers, 1099 workers, creators, and LLC owners who need state-specific tax planning context.',
    primaryKeyword: 'California tax guide',
    semanticKeywords: ['California freelancer taxes', 'California 1099 taxes', 'California self-employment tax'],
    aiSummary: 'California freelancers need to plan for federal self-employment tax plus California income tax, residency rules, and business deductions.',
    summary: [
      'California uses progressive income tax rates, so income level matters more than entity label alone.',
      'Freelancers generally need to track federal self-employment tax separately from California income tax.',
      'Strong recordkeeping for home office, mileage, software, and contractor expenses is especially important.',
    ],
    verdict: 'California freelancer tax strategy is mostly about cash-flow planning, deduction evidence, and residency clarity.',
    stats: [
      { label: 'State focus', value: 'CA', description: 'California residency and source-income rules.' },
      { label: 'Worker type', value: '1099', description: 'Freelancers, consultants, and creators.' },
      { label: 'Planning cadence', value: 'Quarterly', description: 'Estimated tax reviews reduce underpayment risk.' },
    ],
    faqs: [
      {
        question: 'Do California freelancers pay both federal and state taxes?',
        answer: 'Yes. Freelancers commonly plan for federal income tax, federal self-employment tax, and California income tax if they are California residents or have California-source income.',
      },
      {
        question: 'Can California freelancers deduct home office expenses?',
        answer: 'Potentially. The workspace must generally be used regularly and exclusively for business, and records should support the deduction.',
      },
    ],
    related: [
      { label: 'Self-employment tax definition', href: '/definitions/self-employment-tax', description: 'The federal tax layer California freelancers must model.' },
      { label: 'Freelancer tax calculator', href: '/calculators/freelancer-tax-calculator', description: 'Estimate federal and state planning ranges.' },
    ],
    tools: [
      { name: 'Freelancer Tax Calculator', description: 'Estimate planning ranges from income and deductions.', href: '/calculators/freelancer-tax-calculator', icon: 'calculator' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'States', href: '/states' },
      { name: 'California', href: '/states/california' },
    ],
    entityIds: ['state-california', 'term-self-employment-tax', 'deduction-home-office'],
    schemaTypes: ['Article', 'FAQPage', 'BreadcrumbList', 'FinancialService', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author,
  },
  {
    kind: 'state',
    slug: 'texas-llc-taxes',
    path: '/states/texas-llc-taxes',
    title: 'Texas LLC Taxes for Freelancers and Small Business Owners',
    metaTitle: 'Texas LLC Taxes: Freelancer and Small Business Guide',
    description: 'Texas LLC tax guide covering entity context, federal self-employment tax, franchise tax awareness, and deduction planning.',
    primaryKeyword: 'Texas LLC taxes',
    semanticKeywords: ['Texas freelancer taxes', 'Texas LLC tax guide', 'Texas self-employment tax'],
    aiSummary: 'Texas has no individual state income tax, but LLC owners still need federal planning, entity compliance, and possible franchise tax awareness.',
    summary: [
      'Texas LLC owners usually still plan for federal income tax and self-employment tax.',
      'No Texas individual income tax does not eliminate federal estimated tax obligations.',
      'Texas franchise tax context can matter as the business scales.',
    ],
    verdict: 'Texas LLC tax planning is lighter at the state income tax layer but still serious at the federal and entity-compliance layers.',
    faqs: [
      {
        question: 'Does Texas have state income tax for LLC owners?',
        answer: 'Texas does not impose individual state income tax, but LLC owners may still have federal tax obligations and state entity compliance requirements.',
      },
      {
        question: 'Do Texas freelancers need quarterly estimated taxes?',
        answer: 'Many do, because federal income tax and self-employment tax are not automatically withheld from 1099 income.',
      },
    ],
    related: [
      { label: 'Quarterly estimated taxes', href: '/definitions/quarterly-estimated-taxes', description: 'Understand the payment cadence for untaxed income.' },
      { label: 'Florida vs California taxes', href: '/compare/florida-vs-california', description: 'Compare state tax layers for mobile workers.' },
    ],
    tools: [
      { name: 'Freelancer Tax Calculator', description: 'Model income, deductions, and quarterly planning.', href: '/calculators/freelancer-tax-calculator', icon: 'calculator' },
    ],
    breadcrumbs: [
      { name: 'Home', href: '/' },
      { name: 'States', href: '/states' },
      { name: 'Texas LLC Taxes', href: '/states/texas-llc-taxes' },
    ],
    entityIds: ['state-texas', 'business-llc', 'term-quarterly-estimated-taxes'],
    schemaTypes: ['Article', 'FAQPage', 'BreadcrumbList', 'FinancialService', 'Organization'],
    publishedAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-20T00:00:00.000Z',
    author,
  },
];
