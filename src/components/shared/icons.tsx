import {
  LayoutDashboard,
  FileText,
  DollarSign,
  Receipt,
  CreditCard,
  BarChart3,
  Settings,
  ShieldCheck,
  Search,
  Bell,
  User,
  LogOut,
  Menu,
  X,
  Plus,
  HelpCircle,
  FileCode,
  type LucideIcon,
} from "@/config/icons";

export type Icon = LucideIcon;

export const Icons = {
  logo: FileCode,
  dashboard: LayoutDashboard,
  taxReturns: FileText,
  income: DollarSign,
  deductions: Receipt,
  payments: CreditCard,
  reports: BarChart3,
  settings: Settings,
  admin: ShieldCheck,
  search: Search,
  bell: Bell,
  user: User,
  logout: LogOut,
  menu: Menu,
  close: X,
  add: Plus,
  help: HelpCircle,
  creditCard: CreditCard,
};

