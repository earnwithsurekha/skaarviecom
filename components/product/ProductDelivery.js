'use client';

import { useState } from 'react';
import useDeliveryCheck from '@/hooks/useDeliveryCheck';

const formatDate = (value) => new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${value}T00:00:00Z`));

export default function ProductDelivery({ productId }) {
  const [pin, setPin] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('razorpay');
  const delivery = useDeliveryCheck([{ productId, quantity: 1 }], pin, paymentMethod);
  const result = delivery.products?.[0];
  return (
    <section className="rounded-lg border border-gray-200 p-4 dark:border-gray-700" aria-label="Delivery availability">
      <h2 className="font-semibold">Delivery availability</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="text-sm">Delivery PIN
          <input value={pin} onChange={(event) => setPin(event.target.value)} inputMode="numeric" maxLength={6}
            className="ml-2 w-28 rounded border px-2 py-1 text-gray-900" placeholder="6-digit PIN" />
        </label>
        <label className="text-sm">Payment
          <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="ml-2 rounded border px-2 py-1 text-gray-900">
            <option value="razorpay">Prepaid</option><option value="cod">Cash on delivery</option>
          </select>
        </label>
        <button type="button" disabled={delivery.checking} onClick={delivery.check} className="rounded bg-[#5422A6] px-3 py-1 text-sm font-semibold text-white disabled:opacity-50">
          {delivery.checking ? 'Checking...' : 'Check'}
        </button>
      </div>
      {delivery.error && <p role="alert" className="mt-2 text-sm text-red-700">{delivery.error}</p>}
      {result && <div role="status" className="mt-2 text-sm">
        <p>{result.available === true ? 'Delivery available for this payment method.' : result.available === false ? 'Delivery unavailable for this payment method.' : result.message || 'Delivery could not be checked.'}</p>
        {result.available === true && (result.estimatedDeliveryFrom && result.estimatedDeliveryTo
          ? <p>Estimated delivery: {formatDate(result.estimatedDeliveryFrom)}{result.estimatedDeliveryTo !== result.estimatedDeliveryFrom ? ` – ${formatDate(result.estimatedDeliveryTo)}` : ''}.</p>
          : <p>Estimated delivery date is not available yet.</p>)}
      </div>}
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">Shipping charges are calculated at checkout. Delivery is checked again before ordering.</p>
    </section>
  );
}
