import { cache } from 'react';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getProductSeoResult } from '@/lib/productSeoResult.mjs';
export const publicProductSeo = cache((identifier) => getProductSeoResult(
  () => fetchBackend(`/api/public/site/products/${encodeURIComponent(identifier)}`, { next: { revalidate: 300 } })
));
export function productMetadata(result) {
  if (result.status !== 'available') return {
    title: result.status === 'not_found' ? 'Product not found' : 'Product details',
    robots: { index: false, follow: false },
  };
  const { data } = result;
  return { title: data.title, description: data.description, alternates: { canonical: data.url },
    openGraph: { title: data.title, description: data.description, url: data.url, ...(data.image && { images: [data.image] }) },
    twitter: { card: 'summary_large_image', title: data.title, description: data.description, ...(data.image && { images: [data.image] }) } };
}
export function ProductStructuredData({ data }) {
  return data ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data.structuredData).replace(/</g, '\\u003c') }} /> : null;
}
export function ProductSeoUnavailableNotice() {
  return <p role="status" className="bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
    Product search and sharing previews are temporarily unavailable.
  </p>;
}
