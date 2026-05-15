import React from 'react';
import { FAQItem } from '@/lib/seo/types';

interface FAQBlockProps {
  items: FAQItem[];
}

export const FAQBlock: React.FC<FAQBlockProps> = ({ items }) => {
  return (
    <section className="my-12 p-8 bg-white border border-slate-200 rounded-3xl shadow-sm">
      <h2 className="text-3xl font-extrabold mb-8 text-slate-900">
        Frequently Asked Questions
      </h2>
      <div className="space-y-6">
        {items.map((item, index) => (
          <div key={index} className="border-b border-slate-100 last:border-0 pb-6 last:pb-0">
            <h3 className="text-xl font-bold mb-3 text-slate-800 flex gap-3">
              <span className="text-blue-600">Q:</span> {item.question}
            </h3>
            <div className="text-slate-600 leading-relaxed pl-8">
              {item.answer}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
