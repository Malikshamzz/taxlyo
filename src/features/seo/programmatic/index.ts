import { calculatorPages } from './calculator-pages';
import { comparisonPages } from './comparison-pages';
import { entityPages } from './entity-pages';
import { guidePages } from './guide-pages';
import { statePages } from './state-pages';

export const programmaticSeoPages = [
  ...guidePages,
  ...statePages,
  ...comparisonPages,
  ...calculatorPages,
  ...entityPages,
];

export {
  calculatorPages,
  comparisonPages,
  entityPages,
  guidePages,
  statePages,
};
