import { SEOArticle, FAQItem } from '@/lib/seo/types';
import { GlossaryTerm } from '@/entities/glossary/types';
import { StateEntity } from '@/entities/states/types';

export const getGlossaryTerm = async (slug: string): Promise<GlossaryTerm | null> => {
  // Mock data for demonstration
  const terms: Record<string, GlossaryTerm> = {
    'self-employment-tax': {
      term: 'Self-Employment Tax',
      slug: 'self-employment-tax',
      shortAnswer: 'A tax consisting of Social Security and Medicare taxes primarily for individuals who work for themselves.',
      definition: 'Self-employment tax is a tax consisting of Social Security and Medicare taxes primarily for individuals who work for themselves. It is similar to the Social Security and Medicare taxes withheld from the pay of most wage earners.',
    },
    '1099-income': {
      term: '1099 Income',
      slug: '1099-income',
      shortAnswer: 'Income reported on a 1099 form, typically for independent contractors and freelancers.',
      definition: '1099 income refers to earnings received as an independent contractor, freelancer, or through other non-employee channels. This income is reported to the IRS via various 1099 forms, such as the 1099-NEC for non-employee compensation.',
    }
  };

  return terms[slug] || null;
};

export const getRelatedArticles = (slug: string) => {
  return [
    { title: 'How to File Taxes as a Freelancer', href: '/guides/freelancer-tax-guide' },
    { title: 'Top 10 Deductions for 1099 Workers', href: '/deductions/contractor-deductions' },
  ];
};

export const getStateData = async (slug: string): Promise<StateEntity | null> => {
  const states: Record<string, StateEntity> = {
    'california': {
      name: 'California',
      slug: 'california',
      taxRate: '1% - 13.3%',
      deadline: 'April 15',
      summary: 'California has a progressive income tax system with some of the highest rates in the US for high earners.'
    }
  };
  return states[slug] || null;
};
