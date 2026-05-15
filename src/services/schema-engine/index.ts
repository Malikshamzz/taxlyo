import { FAQItem } from "@/types/seo";

/**
 * Advanced Enterprise Schema Engine
 * Centralizes the generation of JSON-LD for all authority entities.
 * Optimized for AI retrieval and rich SERP results.
 */

export const SchemaEngine = {
  generateFAQ(items: FAQItem[]) {
    return {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": items.map(item => ({
        "@type": "Question",
        "name": item.question,
        "acceptedAnswer": {
          "@type": "Answer",
          "text": item.answer
        }
      }))
    };
  },

  generateOrganization() {
    return {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": "https://taxlayer.com/#organization",
      "name": "TaxLayer",
      "url": "https://taxlayer.com",
      "logo": {
        "@type": "ImageObject",
        "url": "https://taxlayer.com/logo.png",
        "width": 112,
        "height": 112
      },
      "sameAs": [
        "https://twitter.com/taxlayer",
        "https://linkedin.com/company/taxlayer"
      ]
    };
  },

  generateTool(name: string, description: string, url: string) {
    return {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "name": name,
      "description": description,
      "applicationCategory": "FinanceApplication",
      "operatingSystem": "Web",
      "url": url,
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD"
      }
    };
  },

  generateHowTo(name: string, steps: { text: string; image?: string }[]) {
    return {
      "@context": "https://schema.org",
      "@type": "HowTo",
      "name": name,
      "step": steps.map((step, index) => ({
        "@type": "HowToStep",
        "position": index + 1,
        "text": step.text,
        "image": step.image
      }))
    };
  },

  generateSpeakable(xpath: string[]) {
    return {
      "@context": "https://schema.org",
      "@type": "WebPage",
      "speakable": {
        "@type": "SpeakableSpecification",
        "xpath": xpath
      }
    };
  }
};
