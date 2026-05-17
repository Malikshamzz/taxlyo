import { GlossaryTerm } from '@/types/entities/glossary';
import { StateEntity } from '@/types/entities/states';

export const getGlossaryTerm = async (slug: string): Promise<GlossaryTerm | null> => {
  // Mock data for demonstration
  const terms: Record<string, GlossaryTerm> = {
    'self-employment-tax': {
      id: 'term-self-employment-tax',
      type: 'term',
      term: 'Self-Employment Tax',
      slug: 'self-employment-tax',
      title: 'Self-Employment Tax',
      description: 'A tax consisting of Social Security and Medicare taxes primarily for individuals who work for themselves.',
      shortAnswer: 'A tax consisting of Social Security and Medicare taxes primarily for individuals who work for themselves.',
      definition: 'Self-employment tax is a tax consisting of Social Security and Medicare taxes primarily for individuals who work for themselves. It is similar to the Social Security and Medicare taxes withheld from the pay of most wage earners.',
      relationships: [],
      metadata: {},
    },
    '1099-income': {
      id: 'term-1099-income',
      type: 'term',
      term: '1099 Income',
      slug: '1099-income',
      title: '1099 Income',
      description: 'Income reported on a 1099 form, typically for independent contractors and freelancers.',
      shortAnswer: 'Income reported on a 1099 form, typically for independent contractors and freelancers.',
      definition: '1099 income refers to earnings received as an independent contractor, freelancer, or through other non-employee channels. This income is reported to the IRS via various 1099 forms, such as the 1099-NEC for non-employee compensation.',
      relationships: [],
      metadata: {},
    }
  };

  return terms[slug] || null;
};

export const getRelatedArticles = (slug: string) => {
  void slug;

  return [
    { title: 'How to File Taxes as a Freelancer', href: '/guides/freelancer-tax-guide' },
    { title: 'Top 10 Deductions for 1099 Workers', href: '/deductions/contractor-deductions' },
  ];
};

export const getStateData = async (slug: string): Promise<StateEntity | null> => {
  const states: Record<string, StateEntity> = {
    'california': {
      id: 'state-california',
      type: 'state',
      name: 'California',
      slug: 'california',
      title: 'California',
      description: 'California freelancer tax guidance, rates, deadlines, and deductions.',
      taxRate: '1% - 13.3%',
      deadline: 'April 15',
      summary: 'California has a progressive income tax system with some of the highest rates in the US for high earners.',
      relationships: [],
      metadata: {},
    }
  };
  return states[slug] || null;
};
