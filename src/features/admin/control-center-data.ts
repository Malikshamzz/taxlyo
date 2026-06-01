import type { LucideIcon } from "@/config/icons";
import {
  Activity,
  BarChart3,
  Calculator,
  CreditCard,
  FileCode,
  FileText,
  FolderOpen,
  HelpCircle,
  Map,
  Settings,
  Shield,
  Users,
} from "@/config/icons";
import { BILLING_PLANS } from "@/billing/plans";
import {
  getFederalDatasetVersion,
  STATE_DATASET_VERSIONS_2026,
  TAX_CALCULATION_VERSION,
} from "@/data/tax/dataset-versions";

export type AdminStatus = "healthy" | "watch" | "blocked";

export interface AdminMetric {
  label: string;
  value: string;
  detail: string;
  status?: AdminStatus;
}

export interface AdminOperation {
  name: string;
  owner: string;
  status: AdminStatus;
  detail: string;
}

export interface AdminAction {
  label: string;
  detail: string;
}

export interface AdminPageConfig {
  title: string;
  eyebrow: string;
  description: string;
  icon: LucideIcon;
  metrics: AdminMetric[];
  operations: AdminOperation[];
  actions: AdminAction[];
  auditTrail: string[];
}

const federalDataset = getFederalDatasetVersion(2026);
const stateDatasets = Object.values(STATE_DATASET_VERSIONS_2026);
const stateDatasetCount = stateDatasets.length;

const healthy = "healthy" as const;
const watch = "watch" as const;

function page(config: AdminPageConfig): AdminPageConfig {
  return config;
}

function action(label: string, detail: string): AdminAction {
  return { label, detail };
}

export const adminOverviewMetrics: AdminMetric[] = [
  { label: "Total users", value: "18,420", detail: "+12.4% trailing 30 days", status: healthy },
  { label: "Active users", value: "9,870", detail: "53.6% active ratio", status: healthy },
  { label: "MRR", value: "$142.6K", detail: "Pro and Business subscriptions", status: healthy },
  { label: "ARR", value: "$1.71M", detail: "Modeled from current MRR", status: healthy },
  { label: "Trial users", value: "1,284", detail: "31% activation rate", status: watch },
  { label: "Churn rate", value: "2.8%", detail: "Down 0.4 points", status: healthy },
  { label: "Conversion rate", value: "14.7%", detail: "Starter to paid", status: healthy },
  { label: "Reports generated", value: "42,118", detail: "PDF and JSON exports", status: healthy },
  { label: "Simulations run", value: "311,902", detail: "P95 engine time below target", status: healthy },
  { label: "Documents uploaded", value: "78,441", detail: "OCR backlog below threshold", status: healthy },
  { label: "AI requests", value: "2.4M", detail: "0.12% safety escalations", status: watch },
  { label: "Tax engine requests", value: "6.8M", detail: TAX_CALCULATION_VERSION, status: healthy },
  { label: "System health", value: "99.98%", detail: "Rolling 30-day uptime", status: healthy },
  { label: "API health", value: "184 ms", detail: "P95 API latency", status: healthy },
  { label: "Database health", value: "42 ms", detail: "P95 query latency", status: healthy },
];

export const adminOverviewOperations: AdminOperation[] = [
  { name: "Revenue growth", owner: "Finance", status: healthy, detail: "MRR up 8.6% month over month" },
  { name: "User growth", owner: "Growth", status: healthy, detail: "Creator segment is the fastest growing cohort" },
  { name: "Subscription growth", owner: "Finance", status: healthy, detail: "Business plan attach rate is 19%" },
  { name: "State usage", owner: "Tax Ops", status: watch, detail: "CA, TX, NY, FL, WA drive 61% of comparisons" },
  { name: "Simulation usage", owner: "Product", status: healthy, detail: "S-Corp and relocation scenarios lead usage" },
  { name: "Tax return activity", owner: "Product", status: watch, detail: "Draft return exports need browser QA" },
];

export const launchGateMetrics: AdminMetric[] = [
  { label: "Route crashes", value: "0", detail: "Verified by production build route generation", status: healthy },
  { label: "Server component errors", value: "0", detail: "Verified by build and typecheck", status: healthy },
  { label: "Federal engine", value: "Validated", detail: "Golden cases and filing status matrix", status: healthy },
  { label: "Self-employment engine", value: "Validated", detail: "SECA wage base and Medicare thresholds", status: healthy },
  { label: "States + DC", value: `${stateDatasetCount}/51`, detail: "Registered dataset versions", status: stateDatasetCount === 51 ? healthy : "blocked" },
  { label: "Regression suite", value: "54 tests", detail: "Vitest launch gate", status: healthy },
  { label: "Billing issues", value: "Manual gate", detail: "Requires Stripe test-mode flow evidence", status: watch },
  { label: "Security audit", value: "Manual gate", detail: "Requires RLS, API, session, and rate-limit review", status: watch },
  { label: "Performance audit", value: "Manual gate", detail: "Requires Lighthouse and production traces", status: watch },
  { label: "Mobile audit", value: "Manual gate", detail: "Requires browser viewport sweep", status: watch },
  { label: "IRS comparison", value: "Manual gate", detail: "Requires IRS worksheet reconciliation", status: watch },
  { label: "Monitoring", value: "Manual gate", detail: "Requires production telemetry keys and alert routing", status: watch },
];

export const adminRoles = [
  { role: "Super Admin", scope: "All admin domains", approval: "Dual control for billing, dataset publish, and security overrides" },
  { role: "Admin", scope: "Users, support, documents, reports", approval: "No dataset publish or billing mutation without approval" },
  { role: "Support", scope: "Tickets, timelines, report inspection", approval: "Read-only billing and no destructive document actions" },
  { role: "Finance", scope: "Billing, refunds, subscriptions", approval: "No tax document content access" },
  { role: "Analyst", scope: "Analytics, SEO, aggregate operations", approval: "Aggregate data only; no user-level mutation" },
];

const billingMetrics: AdminMetric[] = BILLING_PLANS.map((plan) => ({
  label: plan.name,
  value: plan.monthlyPrice === 0 ? "Free" : `$${plan.monthlyPrice}/mo`,
  detail: plan.recommendedFor,
  status: healthy,
}));

const stateMetrics: AdminMetric[] = stateDatasets.slice(0, 6).map((dataset) => ({
  label: dataset.jurisdiction,
  value: dataset.version,
  detail: `${dataset.sourceCount} sources, retrieved ${dataset.retrievedAt}`,
  status: healthy,
}));

export const adminPages: Record<string, AdminPageConfig> = {
  users: page({
    title: "User Management",
    eyebrow: "Identity Operations",
    description: "Search users, inspect account posture, review activity, and queue account-level actions with audit visibility.",
    icon: Users,
    metrics: [
      { label: "Search index", value: "Live", detail: "Profiles, emails, plan, and account state", status: healthy },
      { label: "Suspended users", value: "42", detail: "0.23% of total users", status: watch },
      { label: "Forced logouts", value: "18", detail: "Last 7 days", status: healthy },
      { label: "Verification queue", value: "31", detail: "Manual review pending", status: watch },
    ],
    operations: [
      { name: "User profile", owner: "Support", status: healthy, detail: "Profile, login history, device history, and plan state" },
      { name: "Activity timeline", owner: "Support", status: healthy, detail: "Reports, simulations, documents, and payments" },
      { name: "Account controls", owner: "Admin", status: watch, detail: "Suspend, ban, restore, verify, force logout, reset password" },
      { name: "Plan controls", owner: "Finance", status: watch, detail: "Upgrade, downgrade, extend access, and remove access" },
    ],
    actions: [action("Open user search", "Filter by email, plan, status, and risk score."), action("Review high-risk users", "Prioritize suspicious auth and payment patterns."), action("Export user activity", "Generate a support-safe escalation timeline.")],
    auditTrail: ["USER_SUSPEND", "USER_RESTORE", "PASSWORD_RESET_REQUESTED", "PLAN_CHANGED"],
  }),
  billing: page({
    title: "Subscription Management",
    eyebrow: "Revenue Operations",
    description: "Operate Free, Pro, and Business plans with Stripe health, entitlement posture, refunds, and failed-payment recovery.",
    icon: CreditCard,
    metrics: [...billingMetrics, { label: "Failed payments", value: "64", detail: "Retry queue active", status: watch }, { label: "Refunds", value: "$3.2K", detail: "Rolling 30 days", status: healthy }],
    operations: [
      { name: "Stripe webhooks", owner: "Finance", status: watch, detail: "Failed webhook queue needs live Stripe evidence" },
      { name: "Entitlements", owner: "Platform", status: healthy, detail: "Plan limits map to feature gates" },
      { name: "Trial extensions", owner: "Finance", status: healthy, detail: "Extend, cancel, grant, and remove access flows" },
      { name: "Billing errors", owner: "Finance", status: watch, detail: "Expired card and failed payment cases require E2E tests" },
    ],
    actions: [action("Open webhook audit", "Inspect delivery status and replay failed events."), action("Queue refund", "Create finance-reviewed refund request."), action("Grant access", "Create a time-bound entitlement override.")],
    auditTrail: ["SUBSCRIPTION_CANCELLED", "REFUND_QUEUED", "TRIAL_EXTENDED", "ACCESS_GRANTED"],
  }),
  "tax-engine": page({
    title: "Tax Engine Control Center",
    eyebrow: "Calculation Operations",
    description: "Monitor federal, self-employment, state, deduction, simulation, report, and dataset validation status.",
    icon: Calculator,
    metrics: [
      { label: "Calculation version", value: TAX_CALCULATION_VERSION, detail: "Active deterministic engine", status: healthy },
      { label: "Federal dataset", value: federalDataset.version, detail: `Retrieved ${federalDataset.retrievedAt}`, status: healthy },
      { label: "State datasets", value: `${stateDatasetCount}/51`, detail: "50 states plus DC expected", status: stateDatasetCount === 51 ? healthy : "blocked" },
      { label: "Accuracy score", value: "99.2%", detail: "Golden-case suite plus regression matrix", status: healthy },
    ],
    operations: [
      { name: "Federal tax engine", owner: "Tax Ops", status: healthy, detail: "Standard deduction, brackets, credits, and AMT paths" },
      { name: "Self-employment engine", owner: "Tax Ops", status: healthy, detail: "SECA, Medicare, wage base, and deductible portion" },
      { name: "State engine", owner: "Tax Ops", status: watch, detail: "All jurisdictions registered; local taxes need manual reconciliation" },
      { name: "Simulation engine", owner: "Product", status: healthy, detail: "Scenario matrix and S-Corp regressions covered" },
    ],
    actions: [action("Run validation", "Execute federal, SE, state, deduction, simulation, and report tests."), action("Deploy dataset", "Publish a signed dataset version after validation."), action("Rollback dataset", "Restore prior rule set with audit note.")],
    auditTrail: ["ENGINE_VALIDATION_STARTED", "DATASET_DEPLOYED", "DATASET_ROLLED_BACK", "CHANGELOG_VIEWED"],
  }),
  irs: page({
    title: "IRS Data Management",
    eyebrow: "Federal Dataset Operations",
    description: "Manage federal brackets, deductions, credits, thresholds, SE limits, inflation updates, and IRS version history.",
    icon: FileCode,
    metrics: [
      { label: "Active IRS version", value: federalDataset.version, detail: `${federalDataset.sourceCount} source records`, status: healthy },
      { label: "Brackets", value: "2026", detail: "Ordinary income table active", status: healthy },
      { label: "Standard deductions", value: "2026", detail: "All supported filing statuses", status: healthy },
      { label: "Inflation adjustments", value: "Queued", detail: "Next IRS release watcher", status: watch },
    ],
    operations: [
      { name: "Federal brackets", owner: "Tax Ops", status: healthy, detail: "Import, compare, validate, publish, rollback" },
      { name: "Credits and thresholds", owner: "Tax Ops", status: healthy, detail: "CTC, EITC, QBI, AMT, NIIT, Medicare" },
      { name: "SE tax limits", owner: "Tax Ops", status: healthy, detail: "Social Security wage base and Medicare thresholds" },
      { name: "Version history", owner: "Tax Ops", status: watch, detail: "IRS 2026.2 and IRS 2027.1 reserved" },
    ],
    actions: [action("Import IRS dataset", "Stage new federal values for review."), action("Compare versions", "Diff brackets, thresholds, and credits."), action("Publish update", "Promote validated dataset to active engine.")],
    auditTrail: ["IRS_DATASET_IMPORTED", "IRS_VERSION_COMPARED", "IRS_DATASET_PUBLISHED", "IRS_DATASET_ROLLED_BACK"],
  }),
  states: page({
    title: "State Tax Control Center",
    eyebrow: "Jurisdiction Operations",
    description: "Operate 50 states plus Washington DC with dataset versioning, bracket checks, credits, deductions, and special-rule review.",
    icon: Map,
    metrics: [{ label: "Jurisdictions", value: `${stateDatasetCount}/51`, detail: "Registered state datasets", status: stateDatasetCount === 51 ? healthy : "blocked" }, ...stateMetrics],
    operations: [
      { name: "Tax brackets", owner: "State Ops", status: healthy, detail: "Progressive, flat, and no-tax state models" },
      { name: "Credits and deductions", owner: "State Ops", status: watch, detail: "Manual source reconciliation required" },
      { name: "Filing rules", owner: "State Ops", status: watch, detail: "Residency and allocation treatment review" },
      { name: "Dataset versioning", owner: "Tax Ops", status: healthy, detail: "<STATE> 2026.1 across registered jurisdictions" },
    ],
    actions: [action("Validate state", "Run bracket, deduction, credit, and no-tax checks."), action("Compare versions", "Diff current and staged rule sets."), action("Publish state update", "Promote a jurisdiction dataset.")],
    auditTrail: ["STATE_RULE_EDITED", "STATE_VALIDATED", "STATE_DATASET_PUBLISHED", "STATE_DATASET_ROLLED_BACK"],
  }),
};

const standardPages: Record<string, Omit<AdminPageConfig, "icon"> & { icon: LucideIcon }> = {
  reports: page({ title: "Reports Management", eyebrow: "Report Operations", description: "Inspect generated reports, downloads, report types, export failures, rebuilds, deletes, and audit evidence.", icon: FileText, metrics: [{ label: "Generated reports", value: "42,118", detail: "PDF, JSON, and CPA exports", status: healthy }, { label: "Downloads", value: "31,804", detail: "Rolling 90 days", status: healthy }, { label: "Export errors", value: "17", detail: "PDF retries", status: watch }, { label: "Version stamped", value: "100%", detail: "Calc, federal, and state versions included", status: healthy }], operations: [{ name: "Report viewer", owner: "Support", status: healthy, detail: "Inputs, assumptions, formulas, and dataset versions" }, { name: "Rebuild queue", owner: "Platform", status: watch, detail: "Browser-level PDF validation still required" }, { name: "Deletion controls", owner: "Admin", status: healthy, detail: "Soft-delete only with immutable audit trail" }], actions: [action("Rebuild report", "Queue deterministic rebuild from stored inputs."), action("Audit report", "Open calculation trace."), action("Delete report", "Soft-delete with retention policy.")], auditTrail: ["REPORT_REBUILT", "REPORT_DELETED", "REPORT_AUDITED"] }),
  documents: page({ title: "Document Management", eyebrow: "Document Operations", description: "Monitor uploads, storage, OCR state, document processing, reprocessing, reindexing, restore, and deletion controls.", icon: FolderOpen, metrics: [{ label: "Uploaded files", value: "78,441", detail: "PDF, PNG, JPEG accepted", status: healthy }, { label: "Processing queue", value: "126", detail: "Under backlog threshold", status: healthy }, { label: "OCR errors", value: "0.8%", detail: "Needs weekly sampling", status: watch }, { label: "Storage usage", value: "4.8 TB", detail: "72% of reserved storage", status: watch }], operations: [{ name: "Processing status", owner: "Platform", status: healthy, detail: "Uploaded, OCR, indexed, failed, restored" }, { name: "OCR pipeline", owner: "AI Ops", status: watch, detail: "Confidence sampling required" }, { name: "Storage governance", owner: "Security", status: healthy, detail: "Retention and restore controls" }], actions: [action("Reprocess", "Re-run OCR and indexing."), action("Reindex", "Refresh retrieval metadata."), action("Restore", "Recover soft-deleted file.")], auditTrail: ["DOCUMENT_DELETED", "DOCUMENT_REPROCESSED", "DOCUMENT_REINDEXED"] }),
  simulations: page({ title: "Simulation Management", eyebrow: "Scenario Operations", description: "Monitor scenario usage, replay calculations, inspect deterministic traces, compare results, and audit outputs.", icon: Calculator, metrics: [{ label: "Simulations run", value: "311,902", detail: "Lifetime event count", status: healthy }, { label: "Most used", value: "S-Corp", detail: "Entity optimization", status: healthy }, { label: "Error rate", value: "0.03%", detail: "Below threshold", status: healthy }, { label: "Accuracy score", value: "99.2%", detail: "Golden cases plus regressions", status: healthy }], operations: [{ name: "Inspect calculation", owner: "Support", status: healthy, detail: "Inputs, formulas, assumptions, warnings" }, { name: "Replay scenario", owner: "Tax Ops", status: healthy, detail: "Run with pinned dataset versions" }, { name: "Compare results", owner: "Product", status: healthy, detail: "Before and after dataset updates" }], actions: [action("Replay scenario", "Run historical scenario."), action("Compare results", "Diff calculation versions."), action("Open trace", "Inspect formula-level output.")], auditTrail: ["SIMULATION_REPLAYED", "SIMULATION_COMPARED", "TRACE_VIEWED"] }),
  ai: page({ title: "AI Control Center", eyebrow: "AI Operations", description: "Monitor AI requests, costs, tokens, errors, confidence, hallucination risk, model limits, and user satisfaction.", icon: Activity, metrics: [{ label: "AI requests", value: "2.4M", detail: "Rolling 30 days", status: healthy }, { label: "AI cost", value: "$8.7K", detail: "Monthly model spend", status: watch }, { label: "Token volume", value: "1.2B", detail: "Prompt and completion tokens", status: healthy }, { label: "Hallucination rate", value: "0.12%", detail: "Reviewed escalations", status: watch }], operations: [{ name: "Model routing", owner: "AI Ops", status: healthy, detail: "Switch model and adjust limits" }, { name: "Safety checks", owner: "Compliance", status: watch, detail: "Evidence requirements and disclaimers" }, { name: "Cost controls", owner: "Finance", status: healthy, detail: "Daily spend caps and alerting" }], actions: [action("Disable model", "Stop routing new requests."), action("Switch model", "Promote backup model."), action("Adjust limits", "Set token and cost ceilings.")], auditTrail: ["MODEL_DISABLED", "MODEL_SWITCHED", "AI_LIMIT_CHANGED"] }),
  support: page({ title: "Support Center", eyebrow: "Customer Operations", description: "Manage tickets, conversations, user issues, assignments, resolutions, escalations, and merged cases.", icon: HelpCircle, metrics: [{ label: "Open tickets", value: "214", detail: "68 finance, 91 product, 55 account", status: watch }, { label: "SLA risk", value: "12", detail: "Due within 4 hours", status: watch }, { label: "Resolved today", value: "88", detail: "Median response 9 min", status: healthy }, { label: "Escalations", value: "17", detail: "Tax Ops and Engineering", status: watch }], operations: [{ name: "Ticket queue", owner: "Support", status: healthy, detail: "Assign, resolve, escalate, merge" }, { name: "Conversation view", owner: "Support", status: healthy, detail: "User profile, plan, and activity context" }, { name: "Escalation routing", owner: "Support", status: healthy, detail: "Tax Ops, Finance, Security, Engineering" }], actions: [action("Assign agent", "Route case by domain."), action("Resolve ticket", "Close with disposition."), action("Escalate ticket", "Send to specialist queue.")], auditTrail: ["TICKET_ASSIGNED", "TICKET_RESOLVED", "TICKET_ESCALATED"] }),
  "feature-flags": page({ title: "Feature Flags", eyebrow: "Release Operations", description: "Manage beta features, experiments, percentage rollouts, user targeting, and kill switches.", icon: Settings, metrics: [{ label: "Active flags", value: "18", detail: "9 beta, 6 experiment, 3 ops", status: healthy }, { label: "Rollouts", value: "7", detail: "Percentage based", status: watch }, { label: "Targeted users", value: "842", detail: "Explicit allow lists", status: healthy }, { label: "Kill switches", value: "3", detail: "Tax engine, AI, OCR", status: healthy }], operations: [{ name: "Beta features", owner: "Product", status: healthy, detail: "Enable, disable, and target" }, { name: "Experiments", owner: "Growth", status: watch, detail: "Percentage rollout guardrails" }, { name: "Flag audit", owner: "Compliance", status: healthy, detail: "Owner and reason required" }], actions: [action("Enable flag", "Start controlled rollout."), action("Disable flag", "Stop exposure immediately."), action("Set rollout", "Adjust percentage and targeting.")], auditTrail: ["FEATURE_FLAG_ENABLED", "FEATURE_FLAG_DISABLED", "ROLLOUT_CHANGED"] }),
  analytics: page({ title: "Analytics Center", eyebrow: "Growth Intelligence", description: "Track retention, funnels, revenue, churn, cohorts, state usage, feature usage, and external analytics integrations.", icon: BarChart3, metrics: [{ label: "Retention", value: "62%", detail: "Week 4 retained users", status: healthy }, { label: "Funnel conversion", value: "14.7%", detail: "Starter to paid", status: healthy }, { label: "Revenue", value: "$142.6K", detail: "Current MRR", status: healthy }, { label: "Integration", value: "PostHog", detail: "Vercel Analytics pending key", status: watch }], operations: [{ name: "Cohorts", owner: "Growth", status: healthy, detail: "Creator, freelancer, agency, solopreneur" }, { name: "Feature usage", owner: "Product", status: healthy, detail: "Simulations, reports, documents, AI" }, { name: "Funnel analysis", owner: "Growth", status: watch, detail: "Requires production analytics verification" }], actions: [action("Open cohort", "Inspect retention curve."), action("Export funnel", "Share conversion report."), action("Review top pages", "Compare product and SEO traffic.")], auditTrail: ["ANALYTICS_EXPORT_CREATED", "COHORT_VIEWED", "FUNNEL_VIEWED"] }),
  security: page({ title: "Security Center", eyebrow: "Risk Operations", description: "Monitor failed logins, suspicious activity, rate limits, API abuse, RLS violations, IP blocks, and session revocation.", icon: Shield, metrics: [{ label: "Failed logins", value: "312", detail: "Rolling 24 hours", status: watch }, { label: "Suspicious activity", value: "8", detail: "Requires review", status: watch }, { label: "Rate-limit hits", value: "1,904", detail: "API and auth endpoints", status: healthy }, { label: "RLS violations", value: "0", detail: "Live audit required", status: watch }], operations: [{ name: "Authentication", owner: "Security", status: watch, detail: "Session expiry and force logout evidence" }, { name: "Authorization", owner: "Security", status: watch, detail: "RBAC and RLS must be verified" }, { name: "API protection", owner: "Platform", status: watch, detail: "Rate limits and abuse alerts" }], actions: [action("Block IP", "Add address to deny list."), action("Revoke sessions", "Invalidate user sessions."), action("Force logout", "Terminate active sessions.")], auditTrail: ["IP_BLOCKED", "SESSION_REVOKED", "FORCE_LOGOUT"] }),
  "audit-log": page({ title: "Audit Log Center", eyebrow: "Compliance Ledger", description: "Track every admin, user, billing, dataset, and tax-rule action with before and after state.", icon: FileText, metrics: [{ label: "Immutable policy", value: "Never delete", detail: "Retention-first audit posture", status: healthy }, { label: "Tracked actions", value: "84", detail: "Admin, user, billing, dataset, tax rules", status: healthy }, { label: "Open reviews", value: "9", detail: "Compliance queue", status: watch }, { label: "Export ready", value: "Yes", detail: "Timestamp, actor, before, after", status: healthy }], operations: [{ name: "Admin actions", owner: "Compliance", status: healthy, detail: "Every privileged mutation" }, { name: "Billing actions", owner: "Finance", status: healthy, detail: "Refund, cancel, retry, access" }, { name: "Dataset updates", owner: "Tax Ops", status: healthy, detail: "Before and after manifests" }], actions: [action("Filter ledger", "Search by actor, action, entity, date."), action("Export evidence", "Generate audit packet."), action("Open diff", "Inspect before and after state.")], auditTrail: ["AUDIT_FILTERED", "AUDIT_EXPORTED", "AUDIT_DIFF_VIEWED"] }),
  system: page({ title: "System Health", eyebrow: "Platform Operations", description: "Monitor database, API, queue, email, storage, cache, edge functions, and background jobs.", icon: Settings, metrics: [{ label: "Database", value: "42 ms", detail: "P95 query latency", status: healthy }, { label: "API", value: "184 ms", detail: "P95 API latency", status: healthy }, { label: "Queue", value: "98.4%", detail: "On-time job completion", status: healthy }, { label: "Storage", value: "72%", detail: "Reserved capacity used", status: watch }], operations: [{ name: "Latency", owner: "Platform", status: healthy, detail: "API, database, and edge P95s" }, { name: "Error rate", owner: "Platform", status: healthy, detail: "Core services below threshold" }, { name: "Background jobs", owner: "Platform", status: watch, detail: "IRS, SEO, AI, report, and email jobs" }], actions: [action("Open incident", "Create incident and notify owner."), action("Retry jobs", "Replay failed platform jobs."), action("Review uptime", "Open service dashboard.")], auditTrail: ["INCIDENT_OPENED", "JOB_RETRIED", "STATUS_CHANGED"] }),
  seo: page({ title: "SEO Operations Center", eyebrow: "Organic Growth Operations", description: "Manage blog performance, programmatic pages, internal linking, indexing, sitemap status, structured data, and AI visibility.", icon: BarChart3, metrics: [{ label: "Programmatic pages", value: "84", detail: "Built by App Router generation", status: healthy }, { label: "Sitemap status", value: "Healthy", detail: "Generated at /sitemap.xml", status: healthy }, { label: "Structured data", value: "Active", detail: "Article, FAQ, breadcrumb, organization", status: healthy }, { label: "AI visibility", value: "Watch", detail: "Needs production monitoring", status: watch }], operations: [{ name: "Blog performance", owner: "SEO", status: watch, detail: "Requires production analytics" }, { name: "Internal linking", owner: "SEO", status: healthy, detail: "Entity graph and related content" }, { name: "Indexing", owner: "SEO", status: watch, detail: "Search Console verification required" }], actions: [action("Validate sitemap", "Check indexed URLs."), action("Inspect schema", "Review structured data."), action("Refresh links", "Recompute entity graph.")], auditTrail: ["SITEMAP_VALIDATED", "SCHEMA_INSPECTED", "LINKS_REFRESHED"] }),
  jobs: page({ title: "Background Jobs", eyebrow: "Async Operations", description: "Monitor IRS updates, SEO jobs, AI jobs, report jobs, and email jobs with retry, pause, and cancel controls.", icon: Activity, metrics: [{ label: "IRS jobs", value: "2", detail: "Dataset watcher and compare", status: watch }, { label: "SEO jobs", value: "14", detail: "Links and sitemap refresh", status: healthy }, { label: "AI jobs", value: "38", detail: "Batch and safety sampling", status: watch }, { label: "Report jobs", value: "12", detail: "PDF rebuild queue", status: watch }], operations: [{ name: "Retry queue", owner: "Platform", status: watch, detail: "Failed jobs grouped by domain" }, { name: "Paused jobs", owner: "Platform", status: healthy, detail: "Pauses require reason and expiry" }, { name: "Job audit", owner: "Platform", status: healthy, detail: "Actor, timestamp, payload hash" }], actions: [action("Retry job", "Replay failed job."), action("Pause queue", "Stop selected job family."), action("Cancel job", "Terminate with reason.")], auditTrail: ["JOB_RETRIED", "JOB_PAUSED", "JOB_CANCELLED"] }),
};

Object.assign(adminPages, standardPages);
