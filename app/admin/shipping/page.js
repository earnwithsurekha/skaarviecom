'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
export default function ShippingPage() {
  const [rows, setRows] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ orderId: '', sellerId: '', kind: 'forward', courierId: '', length: '', breadth: '', height: '', weight: '' });
  async function load() { setRows((await api.get('/api/admin/shipping')).data.data); }
  async function download() {
    try {
      const response = await api.get('/api/admin/shipping?export=csv', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = 'shipping-reconciliation.csv'; anchor.click(); URL.revokeObjectURL(url);
    } catch (error) { setMessage(error.response?.data?.message || 'Export could not be downloaded.'); }
  }
  useEffect(() => { load().catch((error) => setMessage(error.response?.data?.message || 'Unable to load shipments.')); }, []);
  async function act(path, body) {
    setBusy(true); setMessage('');
    try { const response = await api.post(path, body); setMessage(response.data.message || 'Carrier operation confirmed.'); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Carrier operation could not be confirmed.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-5xl space-y-6 p-5 text-gray-900"><h1 className="text-2xl font-bold">Shipping, Returns & COD Reconciliation</h1>
    <p>Customer shipping fees remain INR 50 / free above INR 500. Carrier quotes and verified actual charges are separate. Multi-seller COD creation awaits management-approved allocation.</p>
    <button className="rounded border p-3" onClick={download}>Export shipping / COD CSV</button>
    <form className="grid gap-3 rounded border p-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); act('/api/admin/shipping', form); }}>
      {Object.keys(form).filter((key) => key !== 'kind').map((key) => <label key={key} className="grid gap-1 text-sm">{key}<input required className="min-w-0 rounded border p-2" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>)}
      <label className="grid gap-1">Shipment type<select className="rounded border p-2" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option value="forward">Delivery</option><option value="return">Approved return pickup</option></select></label>
      <button disabled={busy} className="rounded bg-primary-600 p-3 text-white">Create shipment intent</button>
    </form>
    {message && <p role="status" className="rounded border p-3">{message}</p>}
    {rows.map((row) => <Shipment key={row.id} row={row} busy={busy} act={act} />)}
    <ReturnReceipt busy={busy} act={act} />
  </main>;
}
function Shipment({ row, busy, act }) {
  const [remote, setRemote] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  return <article className="space-y-3 rounded border bg-white p-4"><h2 className="break-all font-semibold">{row.kind} · {row.status} · {row.order_id}</h2>
    <p className="break-all text-sm">Shipment {row.id} · Seller {row.manufacturer_id} · Merchant reference {row.merchant_reference}</p>
    <p>{row.courier_name} {row.awb} · Quote: {row.quoted_cost ?? 'unavailable'} · Actual: {row.actual_cost ?? 'not recorded'}</p>
    <p>COD expected: {row.cod_expected} · Remitted: {row.cod_remitted ?? 'not recorded'} · Difference: {row.cod_remitted === null ? 'pending' : (Number(row.cod_expected) - Number(row.cod_remitted)).toFixed(2)}</p>
    <div className="flex flex-wrap gap-3"><button disabled={busy} className="rounded border p-2" onClick={() => act(`/api/admin/shipping/${row.id}/pickup`, {})}>Assign AWB / Request pickup</button><button disabled={busy} className="rounded border p-2" onClick={() => act(`/api/admin/shipping/${row.id}/refresh`, {})}>Reconcile tracking</button></div>
    <button disabled={busy} className="rounded border p-2" onClick={() => act(`/api/admin/shipping/${row.id}/cancel`, {})}>Cancel and verify carrier shipment</button>
    {row.status === 'creation_unknown' && <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); act(`/api/admin/shipping/${row.id}/bind`, { providerOrderId: remote }); }}><input aria-label="Existing carrier order ID" required className="min-w-0 rounded border p-2" value={remote} onChange={(event) => setRemote(event.target.value)} /><button disabled={busy} className="rounded border p-2">Bind verified existing carrier order</button></form>}
    <div className="flex flex-wrap gap-2"><input aria-label="Verified financial amount" placeholder="Verified amount" className="min-w-0 rounded border p-2" value={amount} onChange={(event) => setAmount(event.target.value)} /><input aria-label="Invoice or remittance reference" placeholder="Statement / invoice reference" className="min-w-0 rounded border p-2" value={reference} onChange={(event) => setReference(event.target.value)} />
      {['cost', 'cod'].map((type) => <button key={type} disabled={busy} className="rounded border p-2" onClick={() => act(`/api/admin/shipping/${row.id}/financial-record`, { amount, reference, type })}>Record verified {type}</button>)}</div>
  </article>;
}
function ReturnReceipt({ busy, act }) {
  const [orderId, setOrder] = useState('');
  const [receiptReference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  return <form className="space-y-3 rounded border p-4" onSubmit={(event) => { event.preventDefault(); act(`/api/admin/returns/${orderId}/receive`, { receiptReference, confirmedReceived: confirmed }); }}>
    <h2 className="font-semibold">Confirm Physical Warehouse Receipt</h2><p className="text-sm">Verify the received goods and supporting receipt. Carrier return shipments, if registered, must all show delivered. This restores stock once and enables refund approval.</p>
    <input aria-label="Returned order ID" required className="w-full rounded border p-2" placeholder="Order ID" value={orderId} onChange={(event) => setOrder(event.target.value)} />
    <input aria-label="Warehouse receipt reference" required className="w-full rounded border p-2" placeholder="Supporting warehouse receipt reference" value={receiptReference} onChange={(event) => setReference(event.target.value)} />
    <label className="flex gap-2"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />I verified that the complete returned order was physically received.</label>
    <button disabled={busy} className="rounded bg-primary-600 p-3 text-white">Confirm receipt</button>
  </form>;
}
