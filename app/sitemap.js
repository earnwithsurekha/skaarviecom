import { fetchBackend } from '@/lib/serverBackendUrl';
export const dynamic = 'force-dynamic';
export default async function sitemap() {
  const origin = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (!origin) throw new Error('Configure SITE_URL before publishing the sitemap.');
  const response = await fetchBackend('/api/public/site/sitemap', { next: { revalidate: 300 } });
  if (!response.ok) throw new Error('Sitemap product service is unavailable.');
  const content = await fetchBackend('/api/public/site/config', { next: { revalidate: 300 } });
  if (!content.ok) throw new Error('Sitemap content service is unavailable.');
  const config = (await content.json()).data;
  return [{ url: new URL('/', origin).toString() }, { url: new URL('/products', origin).toString() },
    ...config.documents.filter((document) => document.indexable).map((document) => ({ url: new URL(`/information/${document.slug}`, origin).toString() })),
    ...(await response.json()).data];
}
