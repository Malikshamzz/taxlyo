export const siteConfig = {
  name: "TaxLayer",
  description:
    "Enterprise tax management platform - file, track, and optimize your taxes with confidence.",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "https://taxlayer.com",
  logo: "/logo-gettaxlayer.svg",
  ogImage: "/og-default.png",
  creator: "TaxLayer Inc.",
  keywords: [
    "tax filing",
    "tax returns",
    "tax management",
    "fintech",
    "tax software",
  ],
  links: {
    twitter: "https://twitter.com/taxlayer",
    github: "https://github.com/taxlayer",
  },
} as const;

export type SiteConfig = typeof siteConfig;
