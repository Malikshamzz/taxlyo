import React from 'react';

interface ComparisonBlockProps {
  title: string;
  headers: string[];
  rows: string[][];
  highlightIndex?: number;
}

export const ComparisonBlock: React.FC<ComparisonBlockProps> = ({ 
  title, 
  headers, 
  rows,
  highlightIndex
}) => {
  return (
    <div className="my-12 overflow-hidden border border-border rounded-3xl">
      <div className="bg-muted/30 p-6 border-b border-border">
        <h3 className="text-xl font-bold text-foreground">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-muted/10">
              {headers.map((header, i) => (
                <th key={i} className="px-6 py-4 text-sm font-bold text-foreground uppercase tracking-wider border-b border-border">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="hover:bg-secondary/20 transition-colors">
                {row.map((cell, j) => (
                  <td key={j} className={`px-6 py-4 text-muted-foreground border-b border-border/60 ${highlightIndex === j ? 'font-bold text-primary bg-primary/5' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
