import { SeoSiteShell } from "@/components/layout/seo-site-shell";

export default function CalculatorsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <SeoSiteShell>{children}</SeoSiteShell>;
}
