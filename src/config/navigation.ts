import {
  LayoutDashboard,
  FileText,
  FolderOpen,
  DollarSign,
  WalletIcon,
  Receipt,
  CreditCard,
  BarChart3,
  Settings,
  HelpCircle,
  Users,
  Activity,
  Shield,
  Map,
  Calculator,
  FileCode,
  Bell,
  ShieldCheck,
  AlertTriangle,
  type LucideIcon,
} from "@/config/icons";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  disabled?: boolean;
  children?: Omit<NavItem, 'icon' | 'children'>[];
}

export const dashboardNav: NavItem[] = [
  { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { title: 'Simulations', href: '/simulations', icon: Calculator },
  { title: 'Tax Returns', href: '/tax-returns', icon: FileText },
  { title: 'Documents', href: '/documents', icon: FolderOpen },
  { title: 'Income', href: '/income', icon: DollarSign },
  { title: 'Assets', href: '/assets', icon: WalletIcon },
  { title: 'Deductions', href: '/deductions', icon: Receipt },
  { title: 'State Compare', href: '/state-compare', icon: Map },
  { title: 'Payments', href: '/payments', icon: CreditCard },
  { title: 'Reports', href: '/reports', icon: BarChart3 },
  { title: 'Settings', href: '/settings', icon: Settings },
  { title: 'Support', href: '/support', icon: HelpCircle },
];

export const adminNav: NavItem[] = [
  { title: 'Admin Overview', href: '/ms-admin', icon: Shield },
  { title: 'Users', href: '/ms-admin/users', icon: Users },
  { title: 'Access & RBAC', href: '/ms-admin/access', icon: ShieldCheck },
  { title: 'Billing', href: '/ms-admin/billing', icon: CreditCard },
  { title: 'Revenue Ops', href: '/ms-admin/revenue', icon: BarChart3 },
  { title: 'Tax Engine', href: '/ms-admin/tax-engine', icon: Calculator },
  { title: 'Dataset Governance', href: '/ms-admin/datasets', icon: FileCode },
  { title: 'Tax Accuracy', href: '/ms-admin/accuracy', icon: ShieldCheck },
  { title: 'Tax Source Reviews', href: '/ms-admin/tax-reviews', icon: ShieldCheck },
  { title: 'IRS Data', href: '/ms-admin/irs', icon: FileCode },
  { title: 'State Rules', href: '/ms-admin/states', icon: Map },
  { title: 'AI Governance', href: '/ms-admin/ai-governance', icon: Activity },
  { title: 'Reports', href: '/ms-admin/reports', icon: BarChart3 },
  { title: 'Documents', href: '/ms-admin/documents', icon: FolderOpen },
  { title: 'Simulations', href: '/ms-admin/simulations', icon: Calculator },
  { title: 'Customer Success', href: '/ms-admin/customer-success', icon: Users },
  { title: 'Support', href: '/ms-admin/support', icon: HelpCircle },
  { title: 'Security', href: '/ms-admin/security', icon: Shield },
  { title: 'Observability', href: '/ms-admin/observability', icon: Activity },
  { title: 'Jobs', href: '/ms-admin/jobs', icon: Activity },
  { title: 'Releases', href: '/ms-admin/releases', icon: Settings },
  { title: 'Compliance', href: '/ms-admin/compliance', icon: Shield },
  { title: 'Notifications', href: '/ms-admin/notifications', icon: Bell },
  { title: 'Audit Vault', href: '/ms-admin/audit', icon: FileText },
  { title: 'Feature Flags', href: '/ms-admin/feature-flags', icon: Settings },
  { title: 'Analytics', href: '/ms-admin/analytics', icon: Activity },
  { title: 'Audit Log', href: '/ms-admin/audit-log', icon: FileText },
  { title: 'System', href: '/ms-admin/system', icon: Settings },
  { title: 'SEO Ops', href: '/ms-admin/seo', icon: BarChart3 },
  { title: 'Data Quality', href: '/ms-admin/data-quality', icon: AlertTriangle },
];

export const marketingNav = [
  { title: 'Features', href: '/features' },
  { title: 'Pricing', href: '/pricing' },
  { title: 'Blog', href: '/blog' },
  { title: 'About', href: '/about' },
  { title: 'Contact', href: '/contact' },
] as const;

