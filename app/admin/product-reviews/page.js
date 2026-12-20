'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

export default function AdminProductReviews() {
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [reviews, setReviews] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');

  const load = async (signal) => {
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/admin/product-reviews?${new URLSearchParams({ status, page: String(page) })}`, {
        headers: { Authorization: `Bearer ${token}` }, signal, cache: 'no-store',
      });
      const data = await response.json();
      if (!response.ok || data.status !== 'success') throw new Error(data.message || 'Unable to load reviews');
      setReviews(data.data.reviews);
      setHasMore(data.data.hasMore);
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || 'Unable to load reviews');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [status, page]);

  const decide = async (id, decision) => {
    try {
      setSaving(id);
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/admin/product-reviews/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: decision }),
      });
      const data = await response.json();
      if (!response.ok || data.status !== 'success') throw new Error(data.message || 'Unable to update review');
      toast.success('Review updated');
      await load();
    } catch (err) {
      toast.error(err.message || 'Unable to update review');
    } finally {
      setSaving('');
    }
  };

  return (
    <main className="space-y-5">
      <h1 className="text-2xl font-bold">Product Reviews</h1>
      <label className="block text-sm">Review status
        <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="ml-3 rounded border p-2 text-gray-900">
          <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
        </select>
      </label>
      {loading && <p>Loading reviews...</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!loading && !error && !reviews.length && <p>No {status} reviews.</p>}
      {!loading && reviews.map((review) => (
        <article key={review.id} className="space-y-2 rounded border bg-white p-4 text-gray-900">
          <h2 className="font-semibold">{review.product_name}</h2>
          <p>{review.rating} out of 5 &middot; Verified customer</p>
          <p className="whitespace-pre-wrap break-words">{review.comment}</p>
          <div className="flex gap-3">
            {status !== 'approved' && <button type="button" disabled={!!saving} onClick={() => decide(review.id, 'approved')} className="rounded bg-green-700 px-3 py-2 text-white disabled:opacity-50">Approve</button>}
            {status !== 'rejected' && <button type="button" disabled={!!saving} onClick={() => decide(review.id, 'rejected')} className="rounded bg-red-700 px-3 py-2 text-white disabled:opacity-50">Reject</button>}
          </div>
        </article>
      ))}
      <div className="flex gap-3">
        <button type="button" disabled={page === 1 || loading} onClick={() => setPage(page - 1)} className="rounded border px-3 py-2 disabled:opacity-50">Previous</button>
        <span>Page {page}</span>
        <button type="button" disabled={!hasMore || loading} onClick={() => setPage(page + 1)} className="rounded border px-3 py-2 disabled:opacity-50">Next</button>
      </div>
    </main>
  );
}
