'use client';

import { useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import ProductShareButton from './ProductShareButton';

export default function ResellerProductActions({ productId, productName }) {
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  async function generate() {
    setBusy(true);
    try {
      const response = await api.post('/api/reseller/referrals/generate-link', { productId });
      const referralPath = response.data.data?.referralPath;
      if (response.data.status !== 'success' || typeof referralPath !== 'string' || !referralPath.startsWith('/p/'))
        throw new Error('Unable to generate your product sharing link');
      setPath(referralPath);
    } catch (error) { toast.error(error.response?.data?.message || error.message || 'Unable to generate sharing link'); }
    finally { setBusy(false); }
  }
  return <div className="mt-3 space-y-3">
    {!path ? <button type="button" disabled={busy} onClick={generate} className="min-h-11 w-full rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50" style={{ color: 'rgb(var(--color-primary))', borderColor: 'rgb(var(--color-border))' }}>
      {busy ? 'Generating...' : 'Get sharing link'}
    </button> : <>
      <ProductShareButton productId={productId} productName={productName} productUrl={path} source="reseller_catalogue" showLabel />
      <input aria-label={`Sharing link for ${productName}`} readOnly value={typeof window === 'undefined' ? path : `${window.location.origin}${path}`} className="w-full min-w-0 rounded border p-2 text-xs" />
      <Link href={path} className="block text-center text-sm font-medium underline" style={{ color: 'rgb(var(--color-primary))' }}>Shop via customer checkout</Link>
      <p className="text-xs" style={{ color: 'rgb(var(--color-text-secondary))' }}>Your referral is included. Customer sign-in is required to place the order.</p>
    </>}
  </div>;
}
