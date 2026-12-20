'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';
import SellerTickets from '@/components/SellerTickets';
import toast from 'react-hot-toast';

const titles = { profile: 'Business, KYC & Bank Details', returns: 'Returns & Replacements', finances: 'Commission & Payment History', invoices: 'Invoice Management', support: 'Seller Support' };
const labels = {
  companyName: 'Company name', brandName: 'Brand name', contactPerson: 'Contact person', businessType: 'Business type',
  gstNumber: 'GST number (if applicable)', panNumber: 'PAN number (optional)', address: 'Business address', city: 'City',
  state: 'State', pincode: 'PIN code', bankAccountNumber: 'Bank account number', bankIfscCode: 'IFSC code',
  bankAccountHolder: 'Account holder', bankName: 'Bank name', upiId: 'UPI ID (optional)',
};
const documents = { gstCertificate: 'GST certificate (if applicable)', panCard: 'PAN document', cancelledCheque: 'Cancelled cheque', companyLogo: 'Company logo' };
const money = (v) => `INR ${Number(v || 0).toFixed(2)}`;

export default function SellerWorkspacePage() {
  const { section } = useParams();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({});
  const [files, setFiles] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load(signal) {
    try {
      const result = (await api.get(`/api/seller/${section}`, { signal })).data.data;
      if (signal?.aborted) return;
      setData(result);
      if (section === 'profile') setForm(Object.fromEntries(Object.keys(labels).map((k) => [k, result.manufacturer[k] || ''])));
      setError('');
    } catch (err) { if (!signal?.aborted) setError(err.response?.data?.message || 'Unable to load seller information'); }
  }
  useEffect(() => {
    setData(null);
    setError('');
    setFiles({});
    const controller = new AbortController();
    if (titles[section] && section !== 'support') load(controller.signal);
    return () => controller.abort();
  }, [section]);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const body = new FormData();
      for (const [key, value] of Object.entries(form))
        if (value !== (data.manufacturer[key] || '')) body.append(key, value);
      for (const [key, file] of Object.entries(files)) if (file) body.append(key, file);
      await api.put('/api/seller/profile', body, { headers: { 'Content-Type': 'multipart/form-data' } });
      setFiles({});
      toast.success('Submitted for admin approval');
      await load();
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to submit changes'); }
    finally { setBusy(false); }
  }
  async function download(id) {
    setBusy(true);
    try {
      const result = await api.get(`/api/seller/invoices/${id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(result.data);
      const link = document.createElement('a');
      link.href = url; link.download = 'seller-order-invoice.pdf'; link.click();
      URL.revokeObjectURL(url);
    } catch (err) { toast.error('Unable to download invoice'); }
    finally { setBusy(false); }
  }
  if (!titles[section]) return <p>Seller page not found. <Link href="/manufacturer/dashboard">Back to dashboard</Link></p>;
  return <div className="mx-auto max-w-6xl space-y-6" style={{ color: 'rgb(var(--color-text))' }}>
    <h1 className="text-2xl font-bold">{titles[section]}</h1>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {section === 'support' ? <SellerTickets /> : !data && !error ? <p>Loading...</p> : null}
    {section === 'profile' && data && <>
      <div className="rounded-xl bg-primary-50 p-5 text-gray-900">
        <p>Registration/KYC status: <strong>{data.manufacturer.approvalStatus}</strong></p>
        {data.manufacturer.rejectionReason && <p>{data.manufacturer.rejectionReason}</p>}
        <p>Business, KYC and bank changes require admin approval. Current approved details stay active.</p>
        {data.review && <p>Latest change request: <strong>{data.review.status}</strong> {data.review.admin_notes}</p>}
      </div>
      <form onSubmit={submit} className="space-y-5 rounded-xl border p-5">
        <div className="grid gap-4 sm:grid-cols-2">{Object.entries(labels).map(([key, label]) => <label key={key} className="space-y-1 text-sm">{label}<input className="block w-full rounded border p-3" maxLength={key === 'address' ? 1000 : 255} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}</div>
        <h2 className="font-semibold">Verification documents</h2>
        <div className="grid gap-4 sm:grid-cols-2">{Object.entries(documents).map(([key, label]) => <label key={key} className="space-y-2 text-sm"><span className="block">{label}</span>
          {data.manufacturer[`${key}Url`] && <a href={data.manufacturer[`${key}Url`]} target="_blank" rel="noreferrer" className="block text-primary-600 underline">View current document</a>}
          <input type="file" accept={key === 'companyLogo' ? 'image/png,image/jpeg' : 'image/png,image/jpeg,application/pdf'} onChange={(e) => setFiles({ ...files, [key]: e.target.files[0] })} />
        </label>)}</div>
        <p className="text-sm">JPEG/PNG or PDF, up to 5MB each. GST is optional where not applicable.</p>
        <button disabled={busy || data.review?.status === 'pending'} className="rounded bg-primary-600 px-5 py-3 text-white disabled:opacity-50">Submit changes for approval</button>
      </form>
    </>}
    {section === 'returns' && data && <>
      <p>Only your products are shown. Admin handles approval and refunds; use support tickets to coordinate returns or exchanges.</p>
      {data.returns.length === 0 && <p>No returns or replacements.</p>}
      {data.returns.map((r, i) => <div key={i} className="rounded-xl border p-5">
        <Link className="font-semibold text-primary-600" href={`/manufacturer/orders/${r.id}`}>{r.order_number}</Link><p>{r.product_name} · Qty {r.quantity}</p>
        {r.return_status && <p>Return: {r.return_status} · {r.return_reason}</p>}
        {r.replacement_status && <p>Replacement: {r.replacement_status} · {r.replacement_reason} · {r.admin_notes}</p>}
      </div>)}
    </>}
    {section === 'invoices' && data && <>
      <p>Download seller-only order records. These are not GST tax invoices.</p>
      {data.invoices.length === 0 && <p>No invoices yet.</p>}
      {data.invoices.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-5">
        <div><strong>{item.order_number}</strong><p>{new Date(item.created_at).toLocaleDateString('en-IN')} · {item.payment_status} · {money(item.seller_items_total)}</p></div>
        <button disabled={busy} onClick={() => download(item.id)} className="rounded bg-primary-600 px-4 py-2 text-white">Download PDF</button>
      </div>)}
    </>}
    {section === 'finances' && data && <>
      <p>Platform controls pricing margins. Recorded settlement fees and seller payable remain authoritative; no commission rules have changed.</p>
      <h2 className="text-lg font-semibold">Product pricing & commission</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left"><thead><tr>{['Product', 'Seller price', 'Selling price', 'Skaarvi margin', 'Reseller commission'].map((v) => <th className="p-3" key={v}>{v}</th>)}</tr></thead><tbody>{data.products.map((p) => <tr className="border-t" key={p.id}><td className="p-3">{p.name}</td><td>{money(p.cost_price)}</td><td>{money(p.selling_price)}</td><td>{p.skaarvi_margin}%</td><td>{p.reseller_margin}%</td></tr>)}</tbody></table></div>
      <h2 className="text-lg font-semibold">Payment history</h2>
      {data.payments.length === 0 && <p>No settlement payments yet.</p>}
      {data.payments.map((p) => <div className="rounded-xl border p-5" key={p.id}><strong>{p.settlement_id} · {p.status}</strong>
        <p>Gross: {money(p.gross_revenue)} · Platform fee: {money(p.platform_fee_total)} · Net payable: {money(p.net_payable)}</p>
        <p>{p.payment_method || 'Payment not initiated'} · {p.payment_reference || 'No payment reference'}{p.payment_date && ` · ${new Date(p.payment_date).toLocaleDateString('en-IN')}`}</p>
      </div>)}
      <Link href="/manufacturer/settlements" className="text-primary-600 underline">View settlement reports and order breakdowns</Link>
    </>}
  </div>;
}
