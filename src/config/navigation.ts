import {
  LayoutDashboard,
  FileText,
  FolderOpen,
  DollarSign,
  Receipt,
  CreditCard,
  BarChart3,
  Settings,
  HelpCircle,
  Users,
  Activity,
  Shield,
  Map,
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
  { title: 'Tax Returns', href: '/dashboard/tax-returns', icon: FileText },
  { title: 'Documents', href: '/dashboard/documents', icon: FolderOpen },
  { title: 'Income', href: '/dashboard/income', icon: DollarSign },
  { title: 'Deductions', href: '/dashboard/deductions', icon: Receipt },
  { title: 'State Compare', href: '/compare', icon: Map },
  { title: 'Payments', href: '/dashboard/payments', icon: CreditCard },
  { title: 'Reports', href: '/dashboard/reports', icon: BarChart3 },
  { title: 'Settings', href: '/dashboard/settings', icon: Settings },
  { title: 'Support', href: '/dashboard/support', icon: HelpCircle },
];

export const adminNav: NavItem[] = [
  { title: 'Admin Overview', href: '/admin/admin', icon: Shield },
  { title: 'Users', href: '/admin/admin/users', icon: Users },
  { title: 'Analytics', href: '/admin/admin/analytics', icon: Activity },
  { title: 'Audit Log', href: '/admin/admin/audit-log', icon: FileText },
  { title: 'System', href: '/admin/admin/system', icon: Settings },
];

export const marketingNav = [
  { title: 'Features', href: '/features' },
  { title: 'Pricing', href: '/pricing' },
  { title: 'Blog', href: '/blog' },
  { title: 'About', href: '/about' },
  { title: 'Contact', href: '/contact' },
] as const;

