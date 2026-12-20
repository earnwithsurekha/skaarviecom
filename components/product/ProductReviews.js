'use client';

import { useEffect, useState } from 'react';

export default function ProductReviews({ productId }) {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    setLoading(true);
    fetch(`/api/public/product-reviews/${encodeURIComponent(productId)}?page=${page}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || result.status !== 'success') throw new Error(result.message || 'Unable to load reviews');
        setData(result.data);
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [productId, page]);

  const submit = async (event) => {
    event.preventDefault();
    setMessage('');
    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      if (!token) throw new Error('Please sign in to submit a review.');
      const response = await fetch(`/api/public/product-reviews/${encodeURIComponent(productId)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: Number(rating), comment }),
      });
      const result = await response.json();
      if (!response.ok || result.status !== 'success') throw new Error(result.message || 'Unable to submit review');
      setComment('');
      setMessage(result.message);
    } catch (err) {
      setMessage(err.message || 'Unable to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Customer ratings and reviews" className="mt-8 rounded-lg border border-gray-200 bg-white p-5 text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white">
      <h2 className="text-xl font-bold">Customer ratings and reviews</h2>
      {loading && <p className="mt-2">Loading reviews...</p>}
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      {data && (
        <>
          <p className="mt-2">{data.count ? `${data.average.toFixed(1)} out of 5 (${data.count} ${data.count === 1 ? 'review' : 'reviews'})` : 'No reviews yet.'}</p>
          <div className="mt-4 space-y-4">
            {data.reviews.map((review, index) => (
              <article key={`${review.created_at}-${index}`} className="border-t pt-3">
                <p className="font-semibold">{review.rating} out of 5 &middot; Verified customer</p>
                <p className="whitespace-pre-wrap break-words">{review.comment}</p>
              </article>
            ))}
          </div>
          {data.count > 10 && <div className="mt-3 flex gap-3">
            <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="underline disabled:opacity-50">Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * 10 >= data.count} onClick={() => setPage(page + 1)} className="underline disabled:opacity-50">Next</button>
          </div>}
        </>
      )}
      <form onSubmit={submit} className="mt-5 space-y-3 border-t pt-4">
        <h3 className="font-semibold">Write a review</h3>
        <p className="text-sm">Customers can review products from delivered orders. Reviews require administrator approval.</p>
        <label className="block text-sm">Rating
          <select value={rating} onChange={(event) => setRating(event.target.value)} className="ml-3 rounded border p-2 text-gray-900">
            {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} out of 5</option>)}
          </select>
        </label>
        <label className="block text-sm">Your review
          <textarea required maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} className="mt-1 block w-full rounded border p-2 text-gray-900" rows={3} />
        </label>
        <button type="submit" disabled={submitting} className="rounded bg-[#5422A6] px-4 py-2 font-semibold text-white disabled:opacity-50">{submitting ? 'Submitting...' : 'Submit review'}</button>
        {message && <p role="status" className="text-sm">{message}</p>}
      </form>
    </section>
  );
}
