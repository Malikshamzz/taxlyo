import { generateTaxEngineReport, runTaxCalculationPipeline } from "@/services/tax-engine";
import type { AIReadyTaxOutput, TaxProfile } from "@/services/tax-engine";
import type {
  EnterpriseReportBundle,
  EnterpriseReportType,
  ReportAiInsight,
  ReportMetric,
  ReportSection,
} from "../types";

const CURRENCY_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const PERCENT_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});

function money(value: number) {
  return CURRENCY_FORMATTER.format(Math.round(value));
}

function percent(value: number) {
  return PERCENT_FORMATTER.format(value);
}

function compactMetrics(metrics: ReportMetric[]) {
  return metrics.filter((metric) => metric.value.trim().length > 0);
}

function getBestState(output: AIReadyTaxOutput) {
  return output.comparisonData.stateComparisons.reduce((best, state) =>
    state.totalStateTaxes < best.totalStateTaxes ? state : best
  );
}

function getWorstState(output: AIReadyTaxOutput) {
  return output.comparisonData.stateComparisons.reduce((worst, state) =>
    state.totalStateTaxes > worst.totalStateTaxes ? state : worst
  );
}

function buildSummarySection(profile: TaxProfile, output: AIReadyTaxOutput): ReportSection {
  return {
    id: "tax-summary",
    title: "Tax Summary Report",
    summary: "Federal, state, self-employment, effective rate, and after-tax income for the active profile.",
    metrics: compactMetrics([
      { label: "Tax year", value: String(profile.taxYear) },
      { label: "State", value: profile.state },
      { label: "Total liability", value: money(output.taxLiability.total) },
      { label: "Effective rate", value: percent(output.taxLiability.effectiveRate) },
      { label: "Net after tax", value: money(output.taxLiability.netAfterTaxIncome) },
      { label: "Confidence", value: output.confidence },
    ]),
    items: [
      `Federal liability is ${money(output.taxLiability.federal)}.`,
      `State liability is ${money(output.taxLiability.state)} before local review.`,
      `Self-employment tax is ${money(output.taxLiability.selfEmployment)}.`,
    ],
  };
}

function buildQuarterlySection(output: AIReadyTaxOutput): ReportSection {
  return {
    id: "quarterly-report",
    title: "Quarterly Estimated Tax Report",
    summary: "Safe harbor planning and quarterly payment timing for the active projection.",
    metrics: compactMetrics([
      { label: "Quarterly payment", value: money(output.projections.quarterlyPaymentAmount) },
      { label: "Safe harbor total", value: money(output.projections.safeHarborTotal) },
      { label: "Schedule items", value: String(output.projections.paymentSchedule.length) },
    ]),
    items: output.projections.paymentSchedule.map(
      (payment) => `Q${payment.quarter}: ${money(payment.recommendedPayment)} due ${payment.dueDate}`
    ),
  };
}

function buildDeductionSection(profile: TaxProfile, output: AIReadyTaxOutput): ReportSection {
  const deductionTotal = profile.deductions.reduce((sum, deduction) => sum + deduction.amount, 0);

  return {
    id: "deduction-report",
    title: "Deduction Report",
    summary: "Modeled deduction categories, estimated tax impact, and evidence readiness.",
    metrics: compactMetrics([
      { label: "Deduction total", value: money(deductionTotal) },
      { label: "Estimated tax benefit", value: money(output.estimatedSavings.deductions) },
      { label: "Categories", value: String(new Set(profile.deductions.map((item) => item.category)).size) },
    ]),
    items: profile.deductions.length
      ? profile.deductions.map(
          (deduction) =>
            `${deduction.category.replaceAll("_", " ")}: ${money(deduction.amount)}${
              deduction.description ? ` - ${deduction.description}` : ""
            }`
        )
      : ["No deduction records are attached to this profile yet."],
  };
}

function buildAuditRiskSection(output: AIReadyTaxOutput): ReportSection {
  const highPriority = output.recommendations.filter((item) => item.priority === "high");
  const mediumPriority = output.recommendations.filter((item) => item.priority === "medium");

  return {
    id: "audit-risk-report",
    title: "Audit Risk Report",
    summary: "Risk level and recommended controls based on profile completeness, tax exposure, and payment posture.",
    metrics: compactMetrics([
      { label: "Risk level", value: output.riskLevel },
      { label: "High priority issues", value: String(highPriority.length) },
      { label: "Medium priority issues", value: String(mediumPriority.length) },
      { label: "Confidence", value: output.confidence },
    ]),
    items: [...highPriority, ...mediumPriority].slice(0, 6).map((item) => item.nextAction),
  };
}

function buildStateComparisonSection(profile: TaxProfile, output: AIReadyTaxOutput): ReportSection {
  const current =
    output.comparisonData.stateComparisons.find((item) => item.stateCode === profile.state) ??
    output.comparisonData.stateComparisons[0];
  const best = getBestState(output);
  const worst = getWorstState(output);

  return {
    id: "state-comparison-report",
    title: "State Comparison Report",
    summary: "State tax comparison using the same taxable income baseline across modeled jurisdictions.",
    metrics: compactMetrics([
      { label: "Current state", value: `${current.stateCode} ${money(current.totalStateTaxes)}` },
      { label: "Lowest modeled state", value: `${best.stateCode} ${money(best.totalStateTaxes)}` },
      { label: "Highest modeled state", value: `${worst.stateCode} ${money(worst.totalStateTaxes)}` },
      { label: "Current savings gap", value: money(Math.max(0, current.totalStateTaxes - best.totalStateTaxes)) },
    ]),
    items: output.comparisonData.stateComparisons
      .slice(0, 6)
      .map((state) => `${state.stateCode}: ${money(state.totalStateTaxes)} modeled state tax`),
  };
}

function buildBusinessHealthSection(profile: TaxProfile, output: AIReadyTaxOutput): ReportSection {
  const bestEntity = output.comparisonData.scenarioComparisons.reduce((best, scenario) =>
    scenario.savingsVsSoleProp > best.savingsVsSoleProp ? scenario : best
  );

  return {
    id: "business-health-report",
    title: "Business Health Report",
    summary: "Entity posture, net income, savings opportunity, and planning controls for business taxpayers.",
    metrics: compactMetrics([
      { label: "Entity type", value: profile.entityType.replaceAll("_", " ") },
      { label: "Net after tax", value: money(output.taxLiability.netAfterTaxIncome) },
      { label: "Potential savings", value: money(output.estimatedSavings.total) },
      { label: "Best entity model", value: bestEntity.entityType.replaceAll("_", " ") },
    ]),
    items: [
      `Entity optimization opportunity is ${money(output.estimatedSavings.entityOptimization)}.`,
      `Modeled after-tax income is ${money(output.taxLiability.netAfterTaxIncome)}.`,
      `Next planning pass should verify payroll, retirement, and accountable-plan documentation.`,
    ],
  };
}

function buildAiInsights(profile: TaxProfile, output: AIReadyTaxOutput): ReportAiInsight[] {
  const paymentTotal = profile.quarterlyPayments.reduce((sum, payment) => sum + payment, 0);
  const underpaymentExposure = Math.max(0, output.projections.safeHarborTotal - paymentTotal);
  const bestState = getBestState(output);
  const currentState =
    output.comparisonData.stateComparisons.find((state) => state.stateCode === profile.state) ?? bestState;
  const stateSavings = Math.max(0, currentState.totalStateTaxes - bestState.totalStateTaxes);
  const priorYearDelta =
    profile.lastYearTaxLiability === undefined
      ? 0
      : output.taxLiability.total - profile.lastYearTaxLiability;

  return [
    {
      id: "why-liability-changed",
      severity: Math.abs(priorYearDelta) > 5000 ? "warning" : "info",
      title: "Why taxes changed",
      explanation:
        profile.lastYearTaxLiability === undefined
          ? "No prior-year liability was supplied, so this report explains the current liability from the active income, deduction, state, and entity profile."
          : `Current modeled liability is ${money(Math.abs(priorYearDelta))} ${
              priorYearDelta >= 0 ? "higher" : "lower"
            } than the prior-year baseline.`,
      nextAction: "Verify prior-year tax and withholding before relying on safe harbor estimates.",
      estimatedImpact: Math.abs(priorYearDelta),
      confidence: output.confidence,
    },
    {
      id: "deduction-opportunity",
      severity: output.estimatedSavings.deductions > 2500 ? "opportunity" : "info",
      title: "Deduction opportunity",
      explanation: `Current deduction modeling shows about ${money(
        output.estimatedSavings.deductions
      )} of estimated tax benefit.`,
      nextAction: "Attach receipts and classify mixed-use expenses before export.",
      estimatedImpact: output.estimatedSavings.deductions,
      confidence: output.confidence,
    },
    {
      id: "audit-risk",
      severity: output.riskLevel === "high" ? "critical" : output.riskLevel === "medium" ? "warning" : "info",
      title: "Audit risk posture",
      explanation: `The deterministic risk engine rates this profile as ${output.riskLevel} based on exposure, documentation, and planning completeness.`,
      nextAction: "Resolve high-priority recommendations before sharing the report externally.",
      confidence: output.confidence,
    },
    {
      id: "quarterly-underpayment",
      severity: underpaymentExposure > 1000 ? "warning" : "info",
      title: "Quarterly underpayment risk",
      explanation:
        underpaymentExposure > 0
          ? `Scheduled payments are ${money(underpaymentExposure)} below the modeled safe harbor target.`
          : "Scheduled quarterly payments meet or exceed the modeled safe harbor target.",
      nextAction: "Review IRS and state due dates before the next quarterly deadline.",
      estimatedImpact: underpaymentExposure,
      confidence: output.confidence,
    },
    {
      id: "state-comparison",
      severity: stateSavings > 5000 ? "opportunity" : "info",
      title: "State optimization",
      explanation:
        stateSavings > 0
          ? `${bestState.stateCode} is ${money(stateSavings)} lower than the current modeled state baseline.`
          : "The current state is already at or near the lowest modeled state tax outcome.",
      nextAction: "Use the state comparison view before making residency or remote-work decisions.",
      estimatedImpact: stateSavings,
      confidence: output.confidence,
    },
  ];
}

function getReportSections(profile: TaxProfile, output: AIReadyTaxOutput, reportType: EnterpriseReportType) {
  const sections = {
    annual_summary: buildSummarySection(profile, output),
    quarterly: buildQuarterlySection(output),
    deduction: buildDeductionSection(profile, output),
    audit_risk: buildAuditRiskSection(output),
    comparison: buildStateComparisonSection(profile, output),
    business_health: buildBusinessHealthSection(profile, output),
  } satisfies Record<EnterpriseReportType, ReportSection>;

  if (reportType === "annual_summary") {
    return [
      sections.annual_summary,
      sections.quarterly,
      sections.deduction,
      sections.audit_risk,
      sections.comparison,
      sections.business_health,
    ];
  }

  return [sections[reportType], sections.audit_risk];
}

export function buildEnterpriseReportBundle(
  profile: TaxProfile,
  reportType: EnterpriseReportType = "annual_summary",
  output: AIReadyTaxOutput = runTaxCalculationPipeline(profile)
): EnterpriseReportBundle {
  const generatedAt = new Date().toISOString();
  const baseReport = generateTaxEngineReport(profile, output);
  const id = `report-${profile.taxYear}-${profile.state}-${reportType}-${generatedAt.slice(0, 10)}`;

  return {
    id,
    reportType,
    generatedAt,
    baseReport,
    sections: getReportSections(profile, output, reportType),
    aiInsights: buildAiInsights(profile, output),
    exportManifest: {
      supportedFormats: ["pdf", "json"],
      printable: true,
      shareable: true,
      cacheKey: `taxlayer:${id}`,
    },
    compliance: {
      taxYear: profile.taxYear,
      methodology: [
        "Federal, state, self-employment, projection, and comparison values are generated by the TaxLayer tax engine.",
        "Quarterly estimates use the safe harbor target produced by the projection engine.",
        "AI insights are deterministic explanations derived from calculation output and profile data.",
      ],
      assumptions: [
        "State comparison uses the same taxable-income baseline across modeled jurisdictions.",
        "Local taxes and document evidence require final user review before filing.",
        "This report is a planning artifact and not a filed tax return.",
      ],
    },
  };
}

export function flattenReportForExport(bundle: EnterpriseReportBundle): string[] {
  return [
    "TaxLayer Enterprise Tax Report",
    `Report type: ${bundle.reportType.replaceAll("_", " ")}`,
    `Generated: ${new Date(bundle.generatedAt).toLocaleString("en-US")}`,
    `Tax year: ${bundle.compliance.taxYear}`,
    "",
    ...bundle.sections.flatMap((section) => [
      section.title,
      section.summary,
      ...section.metrics.map((metric) => `${metric.label}: ${metric.value}`),
      ...section.items.map((item) => `- ${item}`),
      "",
    ]),
    "AI Insights",
    ...bundle.aiInsights.flatMap((insight) => [
      `${insight.title} (${insight.severity})`,
      insight.explanation,
      `Next action: ${insight.nextAction}`,
      "",
    ]),
    "Methodology",
    ...bundle.compliance.methodology.map((item) => `- ${item}`),
    "",
    "Assumptions",
    ...bundle.compliance.assumptions.map((item) => `- ${item}`),
  ];
}
