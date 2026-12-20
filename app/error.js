'use client';
import { useEffect } from 'react';
import Link from 'next/link';
export default function ErrorPage({ error, reset }) {
  useEffect(() => {
    fetch('/api/public/client-errors', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'CLIENT_RENDER_FAILED', digest: error.digest }) })
      .then((response) => { if (!response.ok) throw new Error('Error report failed.'); })
      .catch((err) => console.warn('[Error monitoring] Report unavailable:', err.name));
  }, [error.digest]);
  return <main className="mx-auto max-w-lg space-y-5 p-8 text-gray-900"><h1 className="text-2xl font-bold">This page could not load</h1>
    <p>Try again or contact Customer Support.</p>{error.digest && <p className="break-all text-sm">Reference: {error.digest}</p>}
    <button className="rounded bg-primary-600 p-3 text-white" onClick={reset}>Try again</button><Link className="block underline" href="/information/help-centre">Help Centre</Link>
  </main>;
}
