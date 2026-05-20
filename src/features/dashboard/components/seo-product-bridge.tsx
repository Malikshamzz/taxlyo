import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const links = [
  { label: "Self-employment tax calculator", href: "/guides/self-employment-tax" },
  { label: "California freelancer tax guide", href: "/states/california" },
  { label: "LLC versus S-Corp basics", href: "/guides/llc-vs-s-corp" },
];

export function SeoProductBridge() {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>Related guidance</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 md:grid-cols-3">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-md border px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {link.label}
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
