import React from 'react';

interface QuoteBlockProps {
  quote: string;
  author: string;
  role: string;
}

export const QuoteBlock: React.FC<QuoteBlockProps> = ({ quote, author, role }) => {
  return (
    <figure className="my-12 p-12 bg-muted/40 rounded-[40px] relative overflow-hidden">
      <div className="absolute -top-6 -left-2 text-[120px] font-serif text-primary/10 select-none">
        “
      </div>
      <blockquote className="relative z-10">
        <p className="text-2xl font-bold text-foreground/90 italic leading-relaxed mb-8">
          {quote}
        </p>
      </blockquote>
      <figcaption className="flex items-center gap-4">
        <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-primary-foreground font-bold">
          {author[0]}
        </div>
        <div>
          <cite className="not-italic font-bold text-foreground block">{author}</cite>
          <span className="text-sm text-muted-foreground">{role}</span>
        </div>
      </figcaption>
    </figure>
  );
};
