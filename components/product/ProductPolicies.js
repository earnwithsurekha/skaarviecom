'use client';

export default function ProductPolicies({ seller, warranty }) {
  return (
    <section className="rounded-lg border border-gray-200 p-4 text-sm dark:border-gray-700" aria-label="Seller and policies">
      <p><strong>Seller:</strong> {seller || 'Seller information unavailable'}</p>
      <p className="mt-2"><strong>Returns:</strong> Delivered orders may be requested for return within 7 days, subject to the order return process.</p>
      <p className="mt-2"><strong>Replacement:</strong> Request within seven days of delivery, subject to admin approval. An active return cannot also have a replacement request.</p>
      <p className="mt-2"><strong>Warranty:</strong> {typeof warranty === 'string' && warranty.trim() ? warranty : 'Warranty information is not available.'}</p>
    </section>
  );
}
