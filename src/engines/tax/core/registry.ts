import type { TaxEngineLayer } from './types';

export interface EngineBoundary {
  layer: TaxEngineLayer;
  owns: string[];
  cannotImportFrom: string[];
}

export const TAX_ENGINE_BOUNDARIES: EngineBoundary[] = [
  {
    layer: 'calculation-engine',
    owns: ['pure arithmetic', 'formula orchestration', 'calculation traces'],
    cannotImportFrom: ['app', 'components', 'features/*/components'],
  },
  {
    layer: 'tax-rule-engine',
    owns: ['federal rule selection', 'tax year versioning', 'rule source manifests'],
    cannotImportFrom: ['app', 'components'],
  },
  {
    layer: 'state-rule-engine',
    owns: ['state adapters', 'local tax adapters', 'reciprocity adapters'],
    cannotImportFrom: ['app', 'components'],
  },
  {
    layer: 'simulation-engine',
    owns: ['scenario input normalization', 'forecast orchestration', 'comparison contracts'],
    cannotImportFrom: ['app', 'components'],
  },
  {
    layer: 'reporting-engine',
    owns: ['report payload contracts', 'export orchestration', 'print-safe summaries'],
    cannotImportFrom: ['app', 'components'],
  },
  {
    layer: 'ai-insight-engine',
    owns: ['structured insight contracts', 'risk narratives', 'recommendation explanations'],
    cannotImportFrom: ['app', 'components'],
  },
] as const;

export function getEngineBoundary(layer: TaxEngineLayer): EngineBoundary {
  const boundary = TAX_ENGINE_BOUNDARIES.find((item) => item.layer === layer);

  if (!boundary) {
    throw new Error(`Unknown tax engine layer: ${layer}`);
  }

  return boundary;
}
