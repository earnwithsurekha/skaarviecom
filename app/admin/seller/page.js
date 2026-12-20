'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import SellerTickets from '@/components/SellerTickets';

export default function SellerAdministration() {
  const [requests, setRequests] = useState([]);
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    try {
      setRequests((await api.get('/api/admin/seller/profile-requests')).data.data.requests);
      setError('');
    } catch (err) { setError(err.response?.data?.message || 'Unable to load profile requests'); }
  }
  useEffect(() => { load(); }, []);
  async function decide(id, status) {
    setBusy(true);
    try {
      await api.patch(`/api/admin/seller/profile-requests/${id}`, { status, notes: notes[id] || '' });
      toast.success(`Request ${status}`);
      await load();
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to review request'); }
    finally { setBusy(false); }
  }
  return <div className="mx-auto max-w-6xl space-y-6" style={{ color: 'rgb(var(--color-text))' }}>
    <h1 className="text-2xl font-bold">Seller Profile Reviews & Marketplace Support</h1>
    <p>Registration approval remains in Manufacturers. Approving these changes updates business, KYC or bank details only.</p>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {requests.length === 0 && !error && <p>No profile change requests.</p>}
    {requests.map((r) => {
      const changes = typeof r.changes === 'string' ? JSON.parse(r.changes) : r.changes;
      return <section key={r.manufacturer_id} className="space-y-3 rounded-xl border p-5">
        <h2 className="font-semibold">{r.company_name} · {r.status}</h2>
        <dl className="grid gap-3 sm:grid-cols-2">{Object.entries(changes).map(([key, value]) => <div key={key}><dt className="text-sm font-semibold">{key}</dt><dd className="break-all">{key.endsWith('Url') ? <a href={value} target="_blank" rel="noreferrer" className="text-primary-600 underline">Review document</a> : value || '(cleared)'}</dd></div>)}</dl>
        {r.admin_notes && <p>{r.admin_notes}</p>}
        {r.status === 'pending' && <><textarea aria-label={`Review notes for ${r.company_name}`} placeholder="Customer-visible review notes" maxLength={1000} className="w-full rounded border p-3" value={notes[r.manufacturer_id] || ''} onChange={(e) => setNotes({ ...notes, [r.manufacturer_id]: e.target.value })} />
          <div className="flex gap-3"><button disabled={busy} onClick={() => decide(r.manufacturer_id, 'approved')} className="rounded bg-green-600 px-5 py-2 text-white">Approve changes</button><button disabled={busy} onClick={() => decide(r.manufacturer_id, 'rejected')} className="rounded bg-red-600 px-5 py-2 text-white">Reject changes</button></div>
        </>}
      </section>;
    })}
    <h2 className="text-xl font-semibold">Seller & reseller support tickets</h2><SellerTickets admin />
  </div>;
}
