import { notFound } from 'next/navigation';
import { publicProductSeo, productMetadata, ProductStructuredData, ProductSeoUnavailableNotice } from '@/lib/storefrontSeo';
export async function generateMetadata({ params }) { return productMetadata(await publicProductSeo(params.id)); }
export default async function ProductLayout({ children, params }) {
  const result = await publicProductSeo(params.id);
  if (result.status === 'not_found') notFound();
  return <>{result.status === 'available' ? <ProductStructuredData data={result.data} /> : <ProductSeoUnavailableNotice />}{children}</>;
}
