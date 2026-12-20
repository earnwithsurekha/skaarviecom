'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';

const money = (value) => `INR ${Number(value || 0).toFixed(2)}`;
export default function ResellerOrderDetails() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api.get(`/api/reseller/orders/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then((response) => setData(response.data.data))
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Unable to load this order'); });
    return () => controller.abort();
  }, [id]);
  return <div className="mx-auto max-w-5xl space-y-5" style={{ color: 'rgb(var(--color-text))' }}>
    <Link href="/reseller/orders" className="text-primary-600 underline">Back to order history</Link>
    <h1 className="text-2xl font-bold">Order Tracking & Details</h1>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {!data && !error && <p>Loading...</p>}
    {data && <>
      <section className="space-y-2 rounded-xl border p-5">
        <h2 className="font-semibold">{data.order.order_number}</h2>
        <p>Order: {data.order.order_status} · Payment: {data.order.payment_status}</p>
        <p>Total: {money(data.order.final_amount)} · Shipping: {money(data.order.shipping_fee)}</p>
        <p>{data.order.customer_name} · {data.order.customer_mobile}</p>
        {data.order.shipping_address && <p className="break-words">{['fullName', 'address', 'city', 'state', 'pincode'].map((key) => data.order.shipping_address[key]).filter(Boolean).join(', ')}</p>}
        {data.order.tracking_number && <p>Tracking number: {data.order.tracking_number}</p>}
        {data.order.courier_name && <p>Courier: {data.order.courier_name}</p>}
      </section>
      <h2 className="text-lg font-semibold">Items & recorded earnings</h2>
      {data.items.map((item) => <section key={item.id} className="rounded-xl border p-5">
        <h3 className="font-semibold">{item.product_name}</h3>
        <p>{[item.selected_size, item.selected_color].filter(Boolean).join(' / ')}</p>
        <p>{item.quantity} x {money(item.unit_price)} = {money(item.total_price)}</p>
        <p>Recorded commission: {money(item.reseller_commission)}</p>
      </section>)}
      <h2 className="text-lg font-semibold">Tracking history</h2>
      {data.statusHistory.length === 0 && <p>No tracking events yet.</p>}
      {data.statusHistory.map((event, i) => <div key={i} className="rounded-lg border p-4"><strong>{event.status}</strong><p>{new Date(event.created_at).toLocaleString('en-IN')} · {event.notes}</p></div>)}
      <Link href="/reseller/support" className="text-primary-600 underline">Contact support about this order</Link>
    </>}
  </div>;
}
