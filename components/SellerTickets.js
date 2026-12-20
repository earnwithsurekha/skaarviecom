'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

export default function SellerTickets({ admin = false }) {
  const base = admin ? '/api/admin/seller' : '/api/seller';
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('in_progress');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ subject: '', description: '', category: 'general', priority: 'medium' });
  async function load() {
    try {
      setTickets((await api.get(`${base}/tickets`)).data.data.tickets);
      setError('');
    } catch (err) { setError(err.response?.data?.message || 'Unable to load support tickets'); }
  }
  useEffect(() => { load(); }, [base]);
  async function open(id) {
    try {
      const detail = (await api.get(`${base}/tickets/${id}`)).data.data;
      setSelected(detail);
      setStatus(detail.ticket.status);
      setMessage('');
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to open ticket'); }
  }
  async function create(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post(`${base}/tickets`, form);
      setForm({ subject: '', description: '', category: 'general', priority: 'medium' });
      toast.success('Ticket created');
      await load();
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to create ticket'); }
    finally { setBusy(false); }
  }
  async function reply(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post(`${base}/tickets/${selected.ticket.id}/reply`, { message, ...(admin && { status }) });
      await open(selected.ticket.id);
      await load();
      toast.success('Reply sent');
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to send reply'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-6">
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {!admin && <form onSubmit={create} className="space-y-3 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">Raise a support ticket</h2>
      <input aria-label="Subject" placeholder="Subject" required maxLength={255} className="w-full rounded border p-3" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      <textarea aria-label="Description" placeholder="Describe your issue" required maxLength={10000} className="w-full rounded border p-3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <div className="flex flex-wrap gap-3">
        <select aria-label="Category" className="rounded border p-3" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{['general', 'technical', 'billing', 'products', 'account', 'other'].map((v) => <option key={v}>{v}</option>)}</select>
        <select aria-label="Priority" className="rounded border p-3" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{['low', 'medium', 'high', 'urgent'].map((v) => <option key={v}>{v}</option>)}</select>
        <button disabled={busy} className="rounded bg-primary-600 px-5 py-3 text-white">Create ticket</button>
      </div>
    </form>}
    <div className="grid gap-3">{tickets.map((ticket) => <button key={ticket.id} onClick={() => open(ticket.id)} className="rounded-xl border p-4 text-left hover:border-primary-500">
      <strong>{ticket.subject}</strong><p className="text-sm">{ticket.company_name || ticket.ticket_number} · {ticket.status} · {ticket.priority}</p>
    </button>)}{!error && tickets.length === 0 && <p>No support tickets yet.</p>}</div>
    {selected && <section className="space-y-4 rounded-xl border p-5">
      <div className="flex justify-between"><h2 className="font-semibold">{selected.ticket.subject}</h2><button onClick={() => setSelected(null)}>Close</button></div>
      <p className="whitespace-pre-wrap">{selected.ticket.description}</p>
      {selected.replies.map((r, i) => <div key={i} className="rounded bg-gray-100 p-3 dark:bg-gray-800"><p className="text-sm">{r.replied_by_type} · {new Date(r.created_at).toLocaleString('en-IN')}</p><p className="whitespace-pre-wrap">{r.message}</p></div>)}
      <form onSubmit={reply} className="space-y-3">
        <textarea aria-label="Reply" required maxLength={10000} value={message} onChange={(e) => setMessage(e.target.value)} className="w-full rounded border p-3" />
        {admin && <select aria-label="Ticket status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border p-3">{['open', 'in_progress', 'resolved', 'closed'].map((v) => <option key={v}>{v}</option>)}</select>}
        <button disabled={busy} className="ml-3 rounded bg-primary-600 px-5 py-3 text-white">Send reply</button>
      </form>
    </section>}
  </div>;
}
