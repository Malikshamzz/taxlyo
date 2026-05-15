export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div>
      <h1 className="text-2xl font-bold">Blog: {slug}</h1>
    </div>
  );
}
