import React from 'react';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ArticleLayout from '@/components/seo/article-layout';
import { ContentRenderer } from '@/components/seo/content-renderer';
import { getStateData } from '@/services/seo-content';
import { generateInternalLinkBlock } from '@/lib/seo/internal-links';
import { SEOBlock } from '@/types/seo';

interface StateFreelancerTaxPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function generateMetadata({ params }: StateFreelancerTaxPageProps): Promise<Metadata> {
  const { slug } = await params;
  const state = await getStateData(slug);
  if (!state) return { title: 'State Not Found' };

  return {
    title: `${state.name} Freelancer Tax Guide (2024) - TaxLayer`,
    description: `Everything you need to know about filing taxes as a freelancer in ${state.name}. Rates, deadlines, and deductions.`,
  };
}

export default async function StateFreelancerTaxPage({ params }: StateFreelancerTaxPageProps) {
  const { slug } = await params;
  const state = await getStateData(slug);
  if (!state) notFound();

  const internalLinks = generateInternalLinkBlock(slug);

  const blocks: SEOBlock[] = [
    {
      id: 'def-1',
      type: 'definition',
      content: {
        term: `${state.name} Freelancer Tax`,
        shortAnswer: `${state.name} freelancers pay federal self-employment tax plus state income tax ranging from ${state.taxRate}.`,
        definition: state.summary
      }
    },
    {
      id: 'stats-1',
      type: 'stats',
      content: {
        stats: [
          { label: 'State Tax Rate', value: state.taxRate, description: 'Progressive brackets' },
          { label: 'Filing Deadline', value: state.deadline, description: 'Standard tax year' },
          { label: '1099 Workers', value: '2.1M+', description: 'Estimated in state' }
        ]
      }
    },
    {
      id: 'takeaway-1',
      type: 'takeaway',
      content: {
        points: [
          `Register with the ${state.name} Department of Revenue.`,
          'Pay quarterly estimated taxes to avoid penalties.',
          'Track all business expenses to lower taxable income.',
          `Keep a copy of your ${state.name} specific tax forms.`
        ]
      }
    },
    {
      id: 'faq-1',
      type: 'faq',
      content: {
        items: [
          { 
            question: `Do I have to pay ${state.name} tax if I work remotely?`, 
            answer: `Yes, if you are a resident of ${state.name} or performed the work while physically present in the state.` 
          },
          { 
            question: `What are the ${state.name} specific deductions?`, 
            answer: `${state.name} offers several unique business tax credits for small businesses and freelancers.` 
          }
        ]
      }
    },
    {
      id: 'links-1',
      type: 'internal-links',
      content: internalLinks
    }
  ];

  return (
    <ArticleLayout
      hero={
        <div className="space-y-4">
          <nav className="text-sm text-blue-600 font-medium mb-4">
            States &raquo; {state.name}
          </nav>
          <h1 className="text-4xl lg:text-6xl font-extrabold text-slate-900 tracking-tight">
            The Ultimate Guide to {state.name} Freelancer Taxes
          </h1>
          <p className="text-xl text-slate-600 max-w-2xl leading-relaxed">
            Master your self-employment taxes in the Golden State. We break down rates, 
            deadlines, and hidden deductions for 1099 workers.
          </p>
        </div>
      }
      author={{
        name: "Sarah Chen, CPA",
        role: "State Tax Specialist",
        updatedAt: "May 2024"
      }}
    >
      <ContentRenderer blocks={blocks} />
    </ArticleLayout>
  );
}
