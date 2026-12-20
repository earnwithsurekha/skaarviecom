import { cache } from 'react';
import { fetchBackend } from '@/lib/serverBackendUrl';
export const publicProductSeo = cache(async (identifier) => {
  const response = await fetchBackend(`/api/public/site/products/${encodeURIComponent(identifier)}`, { next: { revalidate: 300 } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Product metadata service is unavailable.');
  return (await response.json()).data;
});
export function productMetadata(data) {
  if (!data) return { title: 'Product not found', robots: { index: false, follow: false } };
  return { title: data.title, description: data.description, alternates: { canonical: data.url },
    openGraph: { title: data.title, description: data.description, url: data.url, ...(data.image && { images: [data.image] }) },
    twitter: { card: 'summary_large_image', title: data.title, description: data.description, ...(data.image && { images: [data.image] }) } };
}
export function ProductStructuredData({ data }) {
  return data ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data.structuredData).replace(/</g, '\\u003c') }} /> : null;
}
