import type { AIReadyTaxOutput, TaxEngineReport } from "@/services/tax-engine";

export type EnterpriseReportType =
  | "annual_summary"
  | "quarterly"
  | "deduction"
  | "business_health"
  | "audit_risk"
  | "comparison";

export type EnterpriseReportFormat = "pdf" | "json";

export type ReportInsightSeverity = "info" | "opportunity" | "warning" | "critical";

export interface ReportMetric {
  label: string;
  value: string;
  detail?: string;
}

export interface ReportSection {
  id: string;
  title: string;
  summary: string;
  metrics: ReportMetric[];
  items: string[];
}

export interface ReportAiInsight {
  id: string;
  severity: ReportInsightSeverity;
  title: string;
  explanation: string;
  nextAction: string;
  estimatedImpact?: number;
  confidence: AIReadyTaxOutput["confidence"];
}

export interface ReportExportManifest {
  supportedFormats: EnterpriseReportFormat[];
  printable: boolean;
  shareable: boolean;
  cacheKey: string;
}

export interface EnterpriseReportBundle {
  id: string;
  reportType: EnterpriseReportType;
  generatedAt: string;
  baseReport: TaxEngineReport;
  sections: ReportSection[];
  aiInsights: ReportAiInsight[];
  exportManifest: ReportExportManifest;
  compliance: {
    taxYear: number;
    methodology: string[];
    assumptions: string[];
  };
}
