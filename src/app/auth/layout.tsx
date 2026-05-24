export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted px-4 py-12">
      <section className="w-full max-w-md rounded-lg border border-border bg-background p-8 shadow-sm">
        {children}
      </section>
    </main>
  );
}
