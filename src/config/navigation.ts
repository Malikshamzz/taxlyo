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
  { title: 'Admin Overview', href: '/admin', icon: Shield },
  { title: 'Users', href: '/admin/users', icon: Users },
  { title: 'Access & RBAC', href: '/admin/access', icon: ShieldCheck },
  { title: 'Billing', href: '/admin/billing', icon: CreditCard },
  { title: 'Revenue Ops', href: '/admin/revenue', icon: BarChart3 },
  { title: 'Tax Engine', href: '/admin/tax-engine', icon: Calculator },
  { title: 'Dataset Governance', href: '/admin/datasets', icon: FileCode },
  { title: 'Tax Accuracy', href: '/admin/accuracy', icon: ShieldCheck },
  { title: 'IRS Data', href: '/admin/irs', icon: FileCode },
  { title: 'State Rules', href: '/admin/states', icon: Map },
  { title: 'AI Governance', href: '/admin/ai-governance', icon: Activity },
  { title: 'Reports', href: '/admin/reports', icon: BarChart3 },
  { title: 'Documents', href: '/admin/documents', icon: FolderOpen },
  { title: 'Simulations', href: '/admin/simulations', icon: Calculator },
  { title: 'Customer Success', href: '/admin/customer-success', icon: Users },
  { title: 'Support', href: '/admin/support', icon: HelpCircle },
  { title: 'Security', href: '/admin/security', icon: Shield },
  { title: 'Observability', href: '/admin/observability', icon: Activity },
  { title: 'Jobs', href: '/admin/jobs', icon: Activity },
  { title: 'Releases', href: '/admin/releases', icon: Settings },
  { title: 'Compliance', href: '/admin/compliance', icon: Shield },
  { title: 'Notifications', href: '/admin/notifications', icon: Bell },
  { title: 'Audit Vault', href: '/admin/audit', icon: FileText },
  { title: 'Feature Flags', href: '/admin/feature-flags', icon: Settings },
  { title: 'Analytics', href: '/admin/analytics', icon: Activity },
  { title: 'Audit Log', href: '/admin/audit-log', icon: FileText },
  { title: 'System', href: '/admin/system', icon: Settings },
  { title: 'SEO Ops', href: '/admin/seo', icon: BarChart3 },
  { title: 'Data Quality', href: '/admin/data-quality', icon: AlertTriangle },
];

export const marketingNav = [
  { title: 'Features', href: '/features' },
  { title: 'Pricing', href: '/pricing' },
  { title: 'Blog', href: '/blog' },
  { title: 'About', href: '/about' },
  { title: 'Contact', href: '/contact' },
] as const;

