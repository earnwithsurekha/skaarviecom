import { notFound } from 'next/navigation';
import { publicProductSeo, productMetadata, ProductStructuredData } from '@/lib/storefrontSeo';
export async function generateMetadata({ params }) { return productMetadata(await publicProductSeo(params.id)); }
export default async function ProductLayout({ children, params }) {
  const data = await publicProductSeo(params.id);
  if (!data) notFound();
  return <><ProductStructuredData data={data} />{children}</>;
}
