export default async function TaxReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div>
      <h1 className="text-2xl font-bold">Tax Return: {id}</h1>
    </div>
  );
}
