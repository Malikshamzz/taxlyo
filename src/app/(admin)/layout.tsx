export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      {/* TODO: <AdminSidebar /> */}
      <div className="flex flex-1 flex-col">
        {/* TODO: <AdminTopbar /> */}
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
