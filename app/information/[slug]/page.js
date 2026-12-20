import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fetchBackend } from '@/lib/serverBackendUrl';
import PublicHeader from '@/components/PublicHeader';
import Footer from '@/components/Footer';
async function load(slug) {
  const response = await fetchBackend(`/api/public/site/documents/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('Site information is temporarily unavailable.');
  return (await response.json()).data;
}
export async function generateMetadata({ params }) {
  const document = await load(params.slug);
  return { title: `${document.title} | Skaarvi Shop`, robots: { index: !document.awaitingApproval, follow: true } };
}
export default async function InformationPage({ params }) {
  const document = await load(params.slug);
  return <><PublicHeader /><main className="mx-auto min-h-[50vh] max-w-4xl space-y-6 px-5 py-12 text-gray-900">
    <h1 className="text-3xl font-bold">{document.title}</h1>
    {document.awaitingApproval ? <p role="status" className="rounded border border-amber-300 bg-amber-50 p-5">This information is awaiting management and legal approval. No draft is published here.</p> :
      <div className="whitespace-pre-wrap break-words leading-7">{document.body}</div>}
    <nav className="flex flex-wrap gap-5 text-primary-700"><Link href="/customer/orders">My Orders / Tracking</Link><Link href="/customer/support">Customer Support</Link><Link href="/manufacturer/register">Become a Seller</Link><Link href="/register/reseller">Become a Reseller</Link></nav>
  </main><Footer /></>;
}
