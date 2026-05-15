import { Metadata } from 'next';

interface MetadataOptions {
  title: string;
  description: string;
  slug: string;
  image?: string;
  type?: 'article' | 'website';
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
}

export function generateSEOMetadata(options: MetadataOptions): Metadata {
  const { 
    title, 
    description, 
    slug, 
    image = '/images/og-default.jpg', 
    type = 'article',
    publishedTime,
    modifiedTime,
    authors
  } = options;

  const url = `https://taxlayer.com${slug}`;

  return {
    title: `${title} | TaxLayer Intelligence`,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: 'TaxLayer',
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
        },
      ],
      type,
      publishedTime,
      modifiedTime,
      authors,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
  };
}
