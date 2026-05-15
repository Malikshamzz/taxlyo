import React from 'react';

interface DefinitionBlockProps {
  term: string;
  definition: string;
  shortAnswer: string;
}

export const DefinitionBlock: React.FC<DefinitionBlockProps> = ({ term, definition, shortAnswer }) => {
  return (
    <div className="my-10 p-8 bg-blue-50/50 border-l-4 border-blue-600 rounded-r-2xl">
      <h2 className="text-sm font-bold uppercase tracking-wider text-blue-600 mb-2">
        Definition: {term}
      </h2>
      <p className="text-2xl font-bold text-slate-900 mb-4 leading-tight">
        {shortAnswer}
      </p>
      <div className="text-slate-700 text-lg leading-relaxed">
        {definition}
      </div>
    </div>
  );
};
