import {
  ALL_STATE_CODES,
  STATE_TAX_RULES_2026,
  type StateCode,
} from "./2026/states/income-tax";
import {
  getFederalTaxRules,
  normalizeTaxYear,
} from "./federal-rules";
import type { TaxRuleReference, TaxYear } from "./types";

export const TAX_DATASET_RELEASE = "2026.1";
export const TAX_CALCULATION_VERSION = "TaxLayer Calc 2026.1";

export interface TaxDatasetVersion {
  jurisdiction: string;
  taxYear: TaxYear;
  version: string;
  effectiveDate: string;
  retrievedAt: string;
  sourceCount: number;
  sources: TaxRuleReference[];
}

export interface TaxDatasetVersionSnapshot {
  calculationVersion: string;
  federalVersion: TaxDatasetVersion;
  stateVersion: TaxDatasetVersion;
  dataSources: TaxRuleReference[];
}

function latestRetrievedAt(sources: TaxRuleReference[]): string {
  return sources.reduce((latest, source) => {
    return source.retrievedAt > latest ? source.retrievedAt : latest;
  }, "0000-00-00");
}

export function getFederalDatasetVersion(taxYear: number | undefined = 2026): TaxDatasetVersion {
  const normalizedYear = normalizeTaxYear(taxYear);
  const rules = getFederalTaxRules(normalizedYear);

  return {
    jurisdiction: "IRS",
    taxYear: normalizedYear,
    version: `IRS ${normalizedYear}.1`,
    effectiveDate: `${normalizedYear}-01-01`,
    retrievedAt: latestRetrievedAt(rules.sources),
    sourceCount: rules.sources.length,
    sources: rules.sources,
  };
}

export const STATE_DATASET_VERSIONS_2026: Record<StateCode, TaxDatasetVersion> =
  Object.fromEntries(
    ALL_STATE_CODES.map((stateCode) => {
      const rules = STATE_TAX_RULES_2026[stateCode];

      return [
        stateCode,
        {
          jurisdiction: stateCode,
          taxYear: 2026,
          version: `${stateCode} ${TAX_DATASET_RELEASE}`,
          effectiveDate: "2026-01-01",
          retrievedAt: latestRetrievedAt(rules.sources),
          sourceCount: rules.sources.length,
          sources: rules.sources,
        },
      ];
    }),
  ) as Record<StateCode, TaxDatasetVersion>;

export function getStateDatasetVersion(stateCode: string): TaxDatasetVersion {
  const normalizedState = stateCode.toUpperCase() as StateCode;
  const version = STATE_DATASET_VERSIONS_2026[normalizedState];

  if (!version) {
    throw new Error(`Unsupported state dataset: ${stateCode}`);
  }

  return version;
}

export function getTaxDatasetVersionSnapshot(
  taxYear: number | undefined,
  stateCode: string,
): TaxDatasetVersionSnapshot {
  const federalVersion = getFederalDatasetVersion(taxYear);
  const stateVersion = getStateDatasetVersion(stateCode);

  return {
    calculationVersion: TAX_CALCULATION_VERSION,
    federalVersion,
    stateVersion,
    dataSources: [...federalVersion.sources, ...stateVersion.sources],
  };
}
