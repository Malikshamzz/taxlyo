import React from 'react';

interface StatsBlockProps {
  stats: {
    label: string;
    value: string;
    description: string;
  }[];
}

export const StatsBlock: React.FC<StatsBlockProps> = ({ stats }) => {
  return (
    <div className="my-12 grid grid-cols-1 md:grid-cols-3 gap-8">
      {stats.map((stat, index) => (
        <div key={index} className="text-center p-8 bg-muted/40 rounded-3xl border border-border">
          <p className="text-4xl font-extrabold text-primary mb-2">{stat.value}</p>
          <p className="text-lg font-bold text-foreground mb-2">{stat.label}</p>
          <p className="text-sm text-muted-foreground">{stat.description}</p>
        </div>
      ))}
    </div>
  );
};
