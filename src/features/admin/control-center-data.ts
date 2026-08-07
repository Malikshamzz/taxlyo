import type { LucideIcon } from "@/config/icons";
import {
  Activity,
  BarChart3,
  Bell,
  Calculator,
  CreditCard,
  FileCode,
  FileText,
  FolderOpen,
  HelpCircle,
  Map,
  Settings,
  Shield,
  ShieldCheck,
  Users,
  AlertTriangle,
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

export interface AdminMetricSection {
  title: string;
  description: string;
  metrics: AdminMetric[];
}

const healthy = "healthy" as const;
const watch = "watch" as const;

function page(config: AdminPageConfig): AdminPageConfig {
  return config;
}

function action(label: string, detail: string): AdminAction {
  return { label, detail };
}

const federalDataset = getFederalDatasetVersion(2026);
const stateDatasets = Object.values(STATE_DATASET_VERSIONS_2026);
const stateDatasetCount = stateDatasets.length;

export const adminOverviewMetrics: AdminMetric[] = [
  { label: "MRR", value: "$142.6K", detail: "Pro and Business subscriptions", status: healthy },
  { label: "Net revenue retention", value: "118.4%", detail: "Expansion-led revenue growth", status: healthy },
  { label: "Active users", value: "9,870", detail: "Weekly active usage in product", status: healthy },
  { label: "Tax engine requests", value: "6.8M", detail: TAX_CALCULATION_VERSION, status: healthy },
  { label: "System health", value: "99.98%", detail: "Rolling 30-day uptime", status: healthy },
  { label: "Audit coverage", value: "Complete", detail: "Admin, tax, billing, and dataset events", status: healthy },
];

export const adminOverviewSections: AdminMetricSection[] = [
  {
    title: "Financial KPIs",
    description: "Revenue quality, pricing efficiency, and refund posture.",
    metrics: [
      { label: "Net Revenue Retention", value: "118.4%", detail: "Expansion revenue is outpacing contraction", status: healthy },
      { label: "Gross Revenue Retention", value: "96.2%", detail: "Churn and downgrades remain contained", status: healthy },
      { label: "ARPU", value: "$38.40", detail: "Blended across free, pro, and business plans", status: healthy },
      { label: "CAC", value: "$124", detail: "Modeled from current acquisition mix", status: watch },
      { label: "CAC Payback", value: "5.2 mo", detail: "Payback is within the target window", status: healthy },
      { label: "Refund Rate", value: "1.1%", detail: "Rolling 30-day refund rate", status: healthy },
      { label: "Expansion Revenue", value: "$28.4K", detail: "Net expansion from plan upgrades", status: healthy },
      { label: "Contraction Revenue", value: "$9.7K", detail: "Downgrades and seat reductions", status: healthy },
    ],
  },
  {
    title: "Product KPIs",
    description: "Activation, usage depth, and onboarding completion.",
    metrics: [
      { label: "DAU", value: "9,870", detail: "Daily active users across product surfaces", status: healthy },
      { label: "WAU", value: "24,114", detail: "Seven day active users", status: healthy },
      { label: "MAU", value: "31,620", detail: "Monthly active users", status: healthy },
      { label: "Stickiness Ratio", value: "31.2%", detail: "DAU divided by MAU", status: healthy },
      { label: "Activation Rate", value: "62.8%", detail: "Users reaching first value moment", status: healthy },
      { label: "Onboarding Completion", value: "71.4%", detail: "Profile, state, income, and goal steps completed", status: watch },
      { label: "Reports Generated", value: "42,118", detail: "PDF and JSON exports", status: healthy },
      { label: "Simulations Run", value: "311,902", detail: "Scenario engine executions", status: healthy },
    ],
  },
  {
    title: "Infrastructure KPIs",
    description: "Latency, cache efficiency, queue health, and error budget.",
    metrics: [
      { label: "Edge Cache Hit Rate", value: "93.8%", detail: "Static and cached app routes", status: healthy },
      { label: "Redis Hit Rate", value: "98.1%", detail: "Cached calculations and dashboards", status: healthy },
      { label: "Database Connections", value: "42 / 100", detail: "Current active connection pool", status: healthy },
      { label: "Queue Backlog", value: "18", detail: "Background jobs waiting to run", status: watch },
      { label: "Error Budget Remaining", value: "99.4%", detail: "Rolling availability budget", status: healthy },
      { label: "API P95", value: "184 ms", detail: "Production API latency target", status: healthy },
      { label: "DB P95", value: "42 ms", detail: "Production query latency target", status: healthy },
      { label: "Monitoring", value: "99.98%", detail: "Uptime and alerting posture", status: healthy },
    ],
  },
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
  { label: "Federal engine", value: "TAOS review pending", detail: "Level 1 findings need rule, form, worksheet, and source evidence", status: watch },
  { label: "Self-employment engine", value: "Focused tests only", detail: "Add approved worksheet, source, cross-form, and release evidence", status: watch },
  { label: "States + DC", value: `${stateDatasetCount}/51 registered`, detail: "2026 registrations do not certify state-year filing coverage", status: watch },
  { label: "Regression suite", value: "Baseline only", detail: "Generate reproducible rule-package evidence before treating it as a launch gate", status: watch },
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
  access: page({
    title: "Access & RBAC Center",
    eyebrow: "Identity & Access",
    description: "Manage admin accounts, roles, permissions, service accounts, API keys, session posture, and emergency access.",
    icon: Users,
    metrics: [
      { label: "Admin accounts", value: "12", detail: "Privileged operators with audited access", status: healthy },
      { label: "Roles", value: "5", detail: "Super admin, admin, finance, analyst, support", status: healthy },
      { label: "Permissions", value: "34", detail: "Explicit action-level grants", status: healthy },
      { label: "Session overrides", value: "3", detail: "Time-bound emergency sessions", status: watch },
    ],
    operations: [
      { name: "Role matrix", owner: "Security", status: healthy, detail: "Role, permission, and approval mapping" },
      { name: "Session management", owner: "Security", status: healthy, detail: "Active sessions, revocations, expiries, and lockouts" },
      { name: "API keys", owner: "Platform", status: watch, detail: "Service account credentials and rotation schedules" },
      { name: "Emergency access", owner: "Security", status: watch, detail: "Temporary elevated access with reason capture" },
    ],
    actions: [action("Create role", "Define a new permission bundle."), action("Clone role", "Copy permissions for a new operator profile."), action("Grant emergency access", "Issue time-bound access with audit trail.")],
    auditTrail: ["ROLE_CREATED", "ROLE_CLONED", "EMERGENCY_ACCESS_GRANTED", "SESSION_REVOKED"],
  }),
  datasets: page({
    title: "Dataset Governance Center",
    eyebrow: "Dataset Control",
    description: "Track IRS, state, deduction, and simulation datasets through draft, validation, approval, publish, and deprecation states.",
    icon: FileCode,
    metrics: [
      { label: "IRS datasets", value: federalDataset.version, detail: `${federalDataset.sourceCount} source records; TAOS approval evidence is pending`, status: watch },
      { label: "State datasets", value: `${stateDatasetCount}/51`, detail: "2026 registry entries; state-year filing coverage is not certified", status: watch },
      { label: "Deduction datasets", value: "Baseline", detail: "Needs rule, authority, worksheet, and approval coverage", status: watch },
      { label: "Simulation datasets", value: "Baseline", detail: "Scenario defaults are not an accuracy certification", status: watch },
    ],
    operations: [
      { name: "Draft review", owner: "Tax Ops", status: watch, detail: "TAOS must store source diffs, impact analysis, and reviewer disposition" },
      { name: "Validation pipeline", owner: "Tax Ops", status: watch, detail: "Require worksheet/form, jurisdiction, and regression evidence before release" },
      { name: "Approval workflow", owner: "Compliance", status: watch, detail: "Implement two-person tax and engineering approval before publish" },
      { name: "Release states", owner: "Platform", status: watch, detail: "Do not mark a package published without an immutable release manifest" },
    ],
    actions: [action("Compare versions", "Diff current and staged datasets."), action("Promote dataset", "Advance approved data to published."), action("Rollback version", "Restore the previous trusted manifest.")],
    auditTrail: ["DATASET_COMPARE", "DATASET_PROMOTED", "DATASET_ROLLED_BACK", "DATASET_ARCHIVED"],
  }),
  accuracy: page({
    title: "Tax Accuracy Center",
    eyebrow: "Accuracy Command",
    description: "TAOS baseline: track evidence, source coverage, regression gates, and unsupported scenarios before making accuracy claims.",
    icon: ShieldCheck,
    metrics: [
      { label: "Federal coverage", value: "Not certified", detail: "Level 1 audit findings must become source-linked rule and worksheet evidence", status: watch },
      { label: "State validation", value: `${stateDatasetCount}/51 registered`, detail: "Registration is not state-year form/worksheet validation", status: watch },
      { label: "Deduction evidence", value: "Pending", detail: "Track eligibility, limits, phase-outs, source locators, and examples", status: watch },
      { label: "Regression gate", value: "Baseline", detail: "Pass/fail evidence must be generated for every released rule package", status: watch },
    ],
    operations: [
      { name: "Federal accuracy", owner: "Tax Ops", status: watch, detail: "Move from targeted formula tests to approved form and worksheet coverage" },
      { name: "State accuracy", owner: "State Ops", status: watch, detail: "Require state-year conformity, form, worksheet, and source evidence" },
      { name: "Deduction accuracy", owner: "Tax Ops", status: watch, detail: "Require eligibility, limits, phase-outs, elections, and documentation rules" },
      { name: "Simulation traceability", owner: "Product", status: watch, detail: "Replace high-level strings with source-linked calculation ledger entries" },
    ],
    actions: [action("Run regression suite", "Execute all goldens and edge cases."), action("Run accuracy audit", "Compare outputs against source datasets."), action("Generate validation report", "Package evidence for launch review.")],
    auditTrail: ["ACCURACY_AUDIT_STARTED", "REGRESSION_SUITE_RUN", "VALIDATION_REPORT_GENERATED", "RULE_DRIFT_DETECTED"],
  }),
  "ai-governance": page({
    title: "AI Governance Center",
    eyebrow: "AI Governance",
    description: "Monitor latency, cost, error rate, hallucination risk, prompt versions, and safety review workflows.",
    icon: Activity,
    metrics: [
      { label: "Latency", value: "1.8s", detail: "Median completion latency", status: healthy },
      { label: "Cost", value: "$8.7K", detail: "Monthly model spend", status: watch },
      { label: "Error rate", value: "0.18%", detail: "Request and tool failures", status: healthy },
      { label: "Hallucination rate", value: "0.12%", detail: "Reviewed escalations", status: watch },
    ],
    operations: [
      { name: "Model routing", owner: "AI Ops", status: healthy, detail: "Primary and fallback model selection" },
      { name: "Prompt versioning", owner: "AI Ops", status: healthy, detail: "Versioned prompts with rollback support" },
      { name: "Safety review", owner: "Compliance", status: watch, detail: "Unsafe response, disclaimer, and tax-risk review" },
      { name: "Feedback loop", owner: "Product", status: healthy, detail: "Prompt feedback and correction intake" },
    ],
    actions: [action("Roll back prompt", "Restore the previous prompt version."), action("Switch model", "Move traffic to a backup model."), action("Run safety sampling", "Inspect a curated response batch.")],
    auditTrail: ["MODEL_ROUTED", "PROMPT_ROLLED_BACK", "MODEL_SWITCHED", "SAFETY_SAMPLE_REVIEWED"],
  }),
  "data-quality": page({
    title: "Data Quality Center",
    eyebrow: "Data Integrity",
    description: "Detect missing tax rules, invalid brackets, duplicate records, broken relationships, and incomplete jurisdiction data.",
    icon: AlertTriangle,
    metrics: [
      { label: "Missing rules", value: "2", detail: "Open data gaps requiring source review", status: watch },
      { label: "Invalid brackets", value: "0", detail: "Bracket tables pass validation", status: healthy },
      { label: "Duplicate records", value: "1", detail: "Potential duplicate source entry", status: watch },
      { label: "Broken relationships", value: "0", detail: "Linked entities remain consistent", status: healthy },
    ],
    operations: [
      { name: "IRS integrity", owner: "Tax Ops", status: healthy, detail: "Source, version, and jurisdiction checks" },
      { name: "State integrity", owner: "State Ops", status: healthy, detail: "Brackets, credits, exemptions, and no-tax states" },
      { name: "Deduction integrity", owner: "Tax Ops", status: watch, detail: "Eligibility, limit, phase-out, and documentation completeness" },
      { name: "Relationship health", owner: "Platform", status: healthy, detail: "Foreign key and entity mapping stability" },
    ],
    actions: [action("Run integrity scan", "Scan all dataset families for anomalies."), action("Quarantine record", "Isolate a suspect record until review."), action("Publish fix", "Apply corrected values after approval.")],
    auditTrail: ["DATA_SCAN_RUN", "RECORD_QUARANTINED", "FIX_PUBLISHED", "RELATIONSHIP_VALIDATED"],
  }),
  revenue: page({
    title: "Revenue Operations Center",
    eyebrow: "Revenue Ops",
    description: "Track subscription trends, expansion, refunds, coupon usage, and revenue forecasting in one operational view.",
    icon: BarChart3,
    metrics: [
      { label: "MRR", value: "$142.6K", detail: "Current recurring revenue", status: healthy },
      { label: "ARR", value: "$1.71M", detail: "Annualized from current MRR", status: healthy },
      { label: "Expansion revenue", value: "$28.4K", detail: "Net expansion this month", status: healthy },
      { label: "Refund rate", value: "1.1%", detail: "Rolling 30-day refunds", status: healthy },
    ],
    operations: [
      { name: "Cohorts", owner: "Finance", status: healthy, detail: "Plan, acquisition, and retention slices" },
      { name: "Forecasting", owner: "Finance", status: healthy, detail: "MRR and ARR projection models" },
      { name: "Refund analysis", owner: "Finance", status: watch, detail: "Refund reasons and exposure trends" },
      { name: "Coupon usage", owner: "Growth", status: healthy, detail: "Promotion performance and abuse checks" },
    ],
    actions: [action("Review cohort", "Open revenue retention curve."), action("Forecast MRR", "Run the monthly revenue forecast."), action("Audit refunds", "Inspect refund reasons and approvals.")],
    auditTrail: ["COHORT_REVIEWED", "MRR_FORECASTED", "REFUND_AUDITED", "COUPON_RECORDED"],
  }),
  "customer-success": page({
    title: "Customer Success Center",
    eyebrow: "Customer Success",
    description: "Monitor account health, churn risk, satisfaction, onboarding, and support burden for every customer segment.",
    icon: Users,
    metrics: [
      { label: "Health score", value: "82", detail: "Composite usage and retention score", status: healthy },
      { label: "Churn risk", value: "12", detail: "Accounts requiring follow-up", status: watch },
      { label: "NPS", value: "61", detail: "Latest satisfaction survey", status: healthy },
      { label: "Support burden", value: "214", detail: "Open support-linked issues", status: watch },
    ],
    operations: [
      { name: "Onboarding", owner: "Support", status: healthy, detail: "Completion, adoption, and activation tracking" },
      { name: "Retention", owner: "Customer Success", status: healthy, detail: "Renewal risk and expansion opportunities" },
      { name: "Escalations", owner: "Support", status: watch, detail: "High-risk tax, billing, and access issues" },
      { name: "Feedback", owner: "Product", status: healthy, detail: "Customer feedback and feature requests" },
    ],
    actions: [action("Review at-risk accounts", "Prioritize the churn watchlist."), action("Send success outreach", "Trigger a proactive customer message."), action("Escalate onboarding", "Hand a stalled account to support.")],
    auditTrail: ["ACCOUNT_REVIEWED", "OUTREACH_SENT", "ESCALATION_CREATED", "SUCCESS_SCORE_UPDATED"],
  }),
  observability: page({
    title: "Observability Center",
    eyebrow: "Observability",
    description: "Track frontend errors, web vitals, backend faults, queue backlog, and infrastructure health across the stack.",
    icon: Activity,
    metrics: [
      { label: "JS errors", value: "0", detail: "Captured from client telemetry", status: healthy },
      { label: "LCP", value: "1.9s", detail: "Core Web Vitals target", status: healthy },
      { label: "API errors", value: "0.04%", detail: "Backend error rate", status: healthy },
      { label: "Queue backlog", value: "18", detail: "Pending async jobs", status: watch },
    ],
    operations: [
      { name: "Frontend", owner: "Platform", status: healthy, detail: "Browser errors, hydration, and web vitals" },
      { name: "Backend", owner: "Platform", status: healthy, detail: "API faults, DB latency, and edge function errors" },
      { name: "Infrastructure", owner: "Platform", status: healthy, detail: "Vercel, Supabase, storage, and cache health" },
      { name: "Alerting", owner: "Security", status: watch, detail: "Incident routing and escalation coverage" },
    ],
    actions: [action("Inspect incident", "Open the active incident record."), action("Review trace", "Drill into request and job traces."), action("Open dashboard", "Jump to the source monitoring system.")],
    auditTrail: ["INCIDENT_INSPECTED", "TRACE_REVIEWED", "DASHBOARD_OPENED", "ALERT_ESCALATED"],
  }),
  releases: page({
    title: "Release Management Center",
    eyebrow: "Release Control",
    description: "Track deployments, migrations, feature rollouts, canaries, and rollback readiness.",
    icon: Settings,
    metrics: [
      { label: "Active release", value: "v2026.06.02", detail: "Current production deploy", status: healthy },
      { label: "Canary status", value: "Healthy", detail: "Rollout checks passing", status: healthy },
      { label: "Pending migrations", value: "2", detail: "Database work queued", status: watch },
      { label: "Rollback readiness", value: "Ready", detail: "Rollback playbook available", status: healthy },
    ],
    operations: [
      { name: "Deployments", owner: "Platform", status: healthy, detail: "Promote, pause, and compare releases" },
      { name: "Migrations", owner: "Platform", status: watch, detail: "Schema changes and compatibility checks" },
      { name: "Feature rollouts", owner: "Product", status: healthy, detail: "Percentage and allow-list releases" },
      { name: "Rollback plan", owner: "Platform", status: healthy, detail: "Rollback path and release notes" },
    ],
    actions: [action("Promote release", "Advance the current deploy."), action("Roll back release", "Restore the prior production version."), action("Compare deployment", "Diff two release manifests.")],
    auditTrail: ["RELEASE_PROMOTED", "RELEASE_ROLLED_BACK", "MIGRATION_QUEUED", "DEPLOYMENT_COMPARED"],
  }),
  compliance: page({
    title: "Legal & Compliance Center",
    eyebrow: "Legal Controls",
    description: "Track privacy requests, terms, disclaimer versions, and consent logs with timestamped acceptance evidence.",
    icon: Shield,
    metrics: [
      { label: "Privacy requests", value: "14", detail: "Open DSAR and privacy workflows", status: watch },
      { label: "Consent logs", value: "100%", detail: "Acceptance timestamp captured", status: healthy },
      { label: "Terms versions", value: "6", detail: "Versioned terms of service history", status: healthy },
      { label: "Disclaimer versions", value: "4", detail: "Tax and AI disclosure history", status: healthy },
    ],
    operations: [
      { name: "Privacy review", owner: "Compliance", status: watch, detail: "DSAR, deletion, and export requests" },
      { name: "Terms management", owner: "Legal", status: healthy, detail: "Versioned legal terms and acceptance flow" },
      { name: "Consent logs", owner: "Compliance", status: healthy, detail: "Who accepted what and when" },
      { name: "Disclosures", owner: "Legal", status: healthy, detail: "Tax, AI, and product disclaimers" },
    ],
    actions: [action("Review request", "Open a privacy or consent ticket."), action("Export consent", "Generate acceptance evidence."), action("Publish disclaimer", "Promote a new disclosure version.")],
    auditTrail: ["PRIVACY_REQUEST_REVIEWED", "CONSENT_EXPORTED", "DISCLAIMER_PUBLISHED", "TERMS_VERSIONED"],
  }),
  notifications: page({
    title: "Notification Center",
    eyebrow: "Messaging Operations",
    description: "Manage email templates, in-app notifications, and system announcements with delivery and failure monitoring.",
    icon: Bell,
    metrics: [
      { label: "Templates", value: "24", detail: "Email and in-app templates", status: healthy },
      { label: "Delivery rate", value: "99.1%", detail: "Successful message delivery", status: healthy },
      { label: "Open rate", value: "41.8%", detail: "Campaign and system opens", status: healthy },
      { label: "Failures", value: "6", detail: "Messages awaiting retry", status: watch },
    ],
    operations: [
      { name: "Email templates", owner: "Support", status: healthy, detail: "Versioned transactional templates" },
      { name: "In-app notifications", owner: "Product", status: healthy, detail: "Announcements and contextual nudges" },
      { name: "System announcements", owner: "Platform", status: watch, detail: "Maintenance and incident messaging" },
      { name: "Delivery health", owner: "Platform", status: healthy, detail: "Send, open, and failure visibility" },
    ],
    actions: [action("Create template", "Draft a new message template."), action("Send announcement", "Broadcast a system update."), action("Retry delivery", "Replay failed messages.")],
    auditTrail: ["TEMPLATE_CREATED", "ANNOUNCEMENT_SENT", "DELIVERY_RETRIED", "MESSAGE_FAILED"],
  }),
  audit: page({
    title: "Enterprise Audit Vault",
    eyebrow: "Immutable Audit",
    description: "Store immutable records for users, admins, datasets, tax engine events, AI actions, security events, and billing mutations.",
    icon: FileText,
    metrics: [
      { label: "Immutable policy", value: "Never delete", detail: "Audit logs are append-only", status: healthy },
      { label: "Tracked domains", value: "7", detail: "User, admin, dataset, tax, AI, security, billing", status: healthy },
      { label: "Open reviews", value: "9", detail: "Compliance queue", status: watch },
      { label: "Export ready", value: "Yes", detail: "Who, what, when, where, why, before, after", status: healthy },
    ],
    operations: [
      { name: "Admin actions", owner: "Compliance", status: healthy, detail: "Every privileged mutation" },
      { name: "Dataset changes", owner: "Tax Ops", status: healthy, detail: "Before and after manifests" },
      { name: "Tax engine events", owner: "Tax Ops", status: healthy, detail: "Formula changes and validation events" },
      { name: "Billing events", owner: "Finance", status: healthy, detail: "Plan, refund, cancel, and access changes" },
    ],
    actions: [action("Filter ledger", "Search by actor, action, entity, and date."), action("Export evidence", "Generate an audit packet."), action("Open diff", "Inspect before and after state.")],
    auditTrail: ["AUDIT_FILTERED", "AUDIT_EXPORTED", "AUDIT_DIFF_VIEWED", "AUDIT_LOCKED"],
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
      { label: "Accuracy posture", value: "TAOS baseline", detail: "No aggregate accuracy score is certified until coverage and evidence are measured", status: watch },
    ],
    operations: [
      { name: "Federal tax engine", owner: "Tax Ops", status: watch, detail: "Targeted Level 1 audit completed; affected rule paths need TAOS release evidence" },
      { name: "Self-employment engine", owner: "Tax Ops", status: watch, detail: "Preserve focused goldens while adding worksheet, source, and cross-form evidence" },
      { name: "State engine", owner: "Tax Ops", status: watch, detail: "2026 registry only; state-year conformity and form coverage require validation" },
      { name: "Simulation engine", owner: "Product", status: watch, detail: "Simulation output is not filing-grade until tied to an approved rule package" },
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
  simulations: page({ title: "Simulation Management", eyebrow: "Scenario Operations", description: "Monitor scenario usage, replay calculations, inspect deterministic traces, compare results, and audit outputs.", icon: Calculator, metrics: [{ label: "Simulations run", value: "311,902", detail: "Lifetime event count", status: healthy }, { label: "Most used", value: "S-Corp", detail: "Entity optimization", status: healthy }, { label: "Error rate", value: "0.03%", detail: "Below threshold", status: healthy }, { label: "Tax evidence posture", value: "Not certified", detail: "Simulation results require approved TAOS rule-package coverage", status: watch }], operations: [{ name: "Inspect calculation", owner: "Support", status: healthy, detail: "Inputs, formulas, assumptions, warnings" }, { name: "Replay scenario", owner: "Tax Ops", status: watch, detail: "Require pinned rule packages and complete ledger evidence" }, { name: "Compare results", owner: "Product", status: watch, detail: "Compare approved source and rule-package versions before and after updates" }], actions: [action("Replay scenario", "Run historical scenario."), action("Compare results", "Diff calculation versions."), action("Open trace", "Inspect formula-level output.")], auditTrail: ["SIMULATION_REPLAYED", "SIMULATION_COMPARED", "TRACE_VIEWED"] }),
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
