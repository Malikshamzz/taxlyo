import React from 'react';
import { FAQItem } from '@/types/seo';

interface FAQBlockProps {
  items: FAQItem[];
}

export const FAQBlock: React.FC<FAQBlockProps> = ({ items }) => {
  return (
    <section className="my-12 p-8 bg-card border border-border rounded-3xl shadow-sm">
      <h2 className="text-3xl font-extrabold mb-8 text-foreground">
        Frequently Asked Questions
      </h2>
      <div className="space-y-6">
        {items.map((item, index) => (
          <div key={index} className="border-b border-border/50 last:border-0 pb-6 last:pb-0">
            <h3 className="text-xl font-bold mb-3 text-foreground/90 flex gap-3">
              <span className="text-primary">Q:</span> {item.question}
            </h3>
            <div className="text-muted-foreground leading-relaxed pl-8">
              {item.answer}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
