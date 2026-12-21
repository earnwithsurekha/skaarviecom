'use client';
import { useEffect, useState } from 'react';
import { trackMarketing } from '@/lib/marketing';
export default function ShipmentTracking({ orderId, paid }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { if (paid) trackMarketing('Purchase', { orderId }).catch((err) => console.warn('[Marketing] Optional purchase measurement failed:', err.name)); }, [orderId, paid]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/shipping/orders/${orderId}`, { signal: controller.signal, headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` } })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.message); setRows(data.data); })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message || 'Unable to load shipment tracking.'); });
    return () => controller.abort();
  }, [orderId]);
  return <section className="space-y-3 rounded-xl border p-4 text-gray-900 dark:text-white"><h2 className="font-semibold">Carrier Shipments & Return Pickups</h2>
    {error && <p role="alert">{error}</p>}
    {rows.map((row) => <article key={row.id} className="space-y-2 rounded border p-3 text-sm"><p>{row.kind === 'return' ? 'Return pickup' : 'Delivery'}: {row.status}</p>
      {row.awb && <p className="break-all">{row.courier_name} · {row.awb}</p>}{row.eta && <p>Carrier estimate: {row.eta}</p>}
      {(typeof row.tracking_events === 'string' ? JSON.parse(row.tracking_events) : row.tracking_events || []).map((event, index) => <p key={index} className="break-words">{event.date}: {event.activity} {event.location}</p>)}
    </article>)}
    {!error && !rows.length && <p className="text-sm">Carrier tracking will appear after a shipment is registered.</p>}
  </section>;
}
