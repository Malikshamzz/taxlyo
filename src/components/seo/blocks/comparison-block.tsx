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
    <div className="my-12 overflow-hidden border border-slate-200 rounded-3xl">
      <div className="bg-slate-50 p-6 border-b border-slate-200">
        <h3 className="text-xl font-bold text-slate-900">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/50">
              {headers.map((header, i) => (
                <th key={i} className="px-6 py-4 text-sm font-bold text-slate-700 uppercase tracking-wider border-b border-slate-200">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="hover:bg-blue-50/30 transition-colors">
                {row.map((cell, j) => (
                  <td key={j} className={`px-6 py-4 text-slate-600 border-b border-slate-100 ${highlightIndex === j ? 'font-bold text-blue-600 bg-blue-50/10' : ''}`}>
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
