import React from 'react';
import { CheckCircle2 } from 'lucide-react';

interface TakeawayBlockProps {
  points: string[];
}

export const TakeawayBlock: React.FC<TakeawayBlockProps> = ({ points }) => {
  return (
    <div className="my-10 bg-muted/50 border-l-4 border-primary p-8 rounded-r-3xl overflow-hidden relative">
      <div className="absolute top-0 right-0 p-4 opacity-5 dark:opacity-10 text-primary">
        <CheckCircle2 size={120} />
      </div>
      <h3 className="text-xl font-extrabold text-foreground mb-6 flex items-center gap-2">
        <CheckCircle2 className="text-primary" size={24} />
        Key Takeaways
      </h3>
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {points.map((point, index) => (
          <li key={index} className="flex gap-3 text-foreground/95 font-medium">
            <span className="text-primary font-bold">•</span>
            {point}
          </li>
        ))}
      </ul>
    </div>
  );
};
