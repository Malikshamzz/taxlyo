import {
  BarChart3,
  BookOpen,
  Calculator,
  FileText,
  Globe2,
  LifeBuoy,
  Mail,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import { siteConfig } from "@/config/site";

export interface SiteLink {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
}

export interface SiteSection {
  title: string;
  description: string;
  links: SiteLink[];
}

export interface FooterGroup {
  title: string;
  links: Array<Pick<SiteLink, "label" | "href">>;
}

export const primaryMarketingLinks = [
  { label: "Features", href: "/features" },
  { label: "Pricing", href: "/pricing" },
] as const;

export const marketingMegaMenuSections: SiteSection[] = [
  {
    title: "Core pages",
    description: "The four public pages most visitors need first.",
    links: [
      {
        label: "Features",
        href: "/features",
        description: "Tax engine, simulations, reports, documents, and trust systems.",
        icon: Sparkles,
      },
      {
        label: "Pricing",
        href: "/pricing",
        description: "Starter, Pro, and Business plans with clear limits.",
        icon: BarChart3,
      },
      {
        label: "About",
        href: "/about",
        description: "Why Taxlyo exists and what the product stands for.",
        icon: Users,
      },
      {
        label: "Contact",
        href: "/contact",
        description: "Talk to support, partnerships, or billing.",
        icon: Mail,
      },
    ],
  },
  {
    title: "Resources",
    description: "Support content that builds trust before signup.",
    links: [
      {
        label: "Guides",
        href: "/guides",
        description: "Tax education and planning walkthroughs.",
        icon: BookOpen,
      },
      {
        label: "Blog",
        href: "/blog",
        description: "Long-form tax and product articles.",
        icon: FileText,
      },
      {
        label: "Methodology",
        href: "/methodology",
        description: "How calculations, assumptions, and data are handled.",
        icon: Calculator,
      },
      {
        label: "Data sources",
        href: "/data-sources",
        description: "IRS, state, and supporting source references.",
        icon: Globe2,
      },
    ],
  },
  {
    title: "Trust",
    description: "Helpful proof points for buyers and teams.",
    links: [
      {
        label: "Trust",
        href: "/trust",
        description: "The platform's trust and accuracy commitments.",
        icon: ShieldCheck,
      },
      {
        label: "Security",
        href: "/security",
        description: "Security posture, auth, and data handling.",
        icon: ShieldCheck,
      },
      {
        label: "Accuracy policy",
        href: "/accuracy-policy",
        description: "What it means to defend every number shown.",
        icon: Calculator,
      },
      {
        label: "Marketing support",
        href: "/marketing-support",
        description: "A public support path for product questions.",
        icon: LifeBuoy,
      },
    ],
  },
];

export const footerGroups: FooterGroup[] = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/features" },
      { label: "Pricing", href: "/pricing" },
      { label: "Tax Intelligence", href: "/tax-intelligence" },
      { label: "State Intelligence", href: "/state-intelligence" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Guides", href: "/guides" },
      { label: "Blog", href: "/blog" },
      { label: "Methodology", href: "/methodology" },
      { label: "Data Sources", href: "/data-sources" },
      { label: "Editorial Standards", href: "/editorial-standards" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "Security", href: "/security" },
      { label: "Trust", href: "/trust" },
      { label: "Marketing Support", href: "/marketing-support" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy", href: "/legal/privacy" },
      { label: "Terms", href: "/legal/terms" },
      { label: "Accuracy Policy", href: "/accuracy-policy" },
      { label: "Editorial Standards", href: "/editorial-standards" },
    ],
  },
];

export const siteFacts = [
  { label: "Tax year", value: "2026" },
  { label: "Jurisdictions", value: "51" },
  { label: "Calculation style", value: "Deterministic" },
  { label: "Support", value: siteConfig.supportEmail },
] as const;
