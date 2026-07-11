import React from 'react';

interface DefinitionBlockProps {
  term: string;
  definition: string;
  shortAnswer: string;
}

export const DefinitionBlock: React.FC<DefinitionBlockProps> = ({ term, definition, shortAnswer }) => {
  return (
    <div className="my-10 p-8 bg-secondary/40 border-l-4 border-primary rounded-r-2xl">
      <h2 className="text-sm font-bold uppercase tracking-wider text-primary mb-2">
        Definition: {term}
      </h2>
      <p className="text-2xl font-bold text-foreground mb-4 leading-tight">
        {shortAnswer}
      </p>
      <div className="text-muted-foreground text-lg leading-relaxed">
        {definition}
      </div>
    </div>
  );
};
