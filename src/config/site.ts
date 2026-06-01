export const siteConfig = {
  name: "Taxlyo",
  description:
    "Enterprise tax management platform - file, track, and optimize your taxes with confidence.",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "https://taxlyo.com",
  supportEmail: "support@taxlyo.com",
  logo: "/taxlyo-logo.svg",
  logoDark: "/taxlyo-logo-dark.svg",
  favicon: "/taxlyo-favicon.svg",
  ogImage: "/og-default.png",
  creator: "Taxlyo Inc.",
  colors: {
    primary: "#0173e0",
    secondary: "#228aee",
    third: "#43a3fc",
    pastel: "#64b4fa",
    light: "#b6e3ff",
    darkAppBackground: "#212121",
  },
  keywords: [
    "tax filing",
    "tax returns",
    "tax management",
    "fintech",
    "tax software",
  ],
  links: {
    twitter: "https://twitter.com/taxlyo",
    github: "https://github.com/taxlyo",
  },
} as const;

export type SiteConfig = typeof siteConfig;
