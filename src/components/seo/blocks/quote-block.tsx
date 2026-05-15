import React from 'react';

interface QuoteBlockProps {
  quote: string;
  author: string;
  role: string;
}

export const QuoteBlock: React.FC<QuoteBlockProps> = ({ quote, author, role }) => {
  return (
    <figure className="my-12 p-12 bg-slate-50 rounded-[40px] relative overflow-hidden">
      <div className="absolute -top-6 -left-2 text-[120px] font-serif text-blue-200 opacity-50 select-none">
        “
      </div>
      <blockquote className="relative z-10">
        <p className="text-2xl font-bold text-slate-800 italic leading-relaxed mb-8">
          {quote}
        </p>
      </blockquote>
      <figcaption className="flex items-center gap-4">
        <div className="w-12 h-12 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold">
          {author[0]}
        </div>
        <div>
          <cite className="not-italic font-bold text-slate-900 block">{author}</cite>
          <span className="text-sm text-slate-500">{role}</span>
        </div>
      </figcaption>
    </figure>
  );
};
