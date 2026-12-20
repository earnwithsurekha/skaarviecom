'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';
import toast from 'react-hot-toast';

export default function ResellerTicketConversation() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function load(signal) {
    try {
      setData((await api.get(`/api/reseller/support/tickets/${encodeURIComponent(id)}`, { signal })).data.data);
      setError('');
    } catch (err) { if (!signal?.aborted) setError(err.response?.data?.message || 'Unable to load support conversation'); }
  }
  useEffect(() => {
    const controller = new AbortController(); load(controller.signal);
    return () => controller.abort();
  }, [id]);
  async function reply(event) {
    event.preventDefault(); setBusy(true);
    try {
      await api.post(`/api/reseller/support/tickets/${encodeURIComponent(id)}/reply`, { message });
      setMessage(''); await load(); toast.success('Reply sent');
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to send reply'); }
    finally { setBusy(false); }
  }
  return <div className="mx-auto max-w-4xl space-y-5" style={{ color: 'rgb(var(--color-text))' }}>
    <Link href="/reseller/support" className="text-primary-600 underline">Back to support tickets</Link>
    <h1 className="text-2xl font-bold">Support Conversation</h1>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {!data && !error && <p>Loading...</p>}
    {data && <>
      <section className="rounded-xl border p-5"><h2 className="font-semibold">{data.ticket.subject}</h2><p>{data.ticket.ticket_number} · {data.ticket.status}</p><p className="mt-3 whitespace-pre-wrap">{data.ticket.description}</p></section>
      {data.replies.map((r) => <section key={r.id} className="rounded-xl border p-5"><p className="text-sm">{r.replier_name || r.replied_by_type} · {new Date(r.created_at).toLocaleString('en-IN')}</p><p className="mt-2 whitespace-pre-wrap">{r.message}</p></section>)}
      <form onSubmit={reply} className="space-y-3"><label className="block">Reply<textarea required maxLength={10000} value={message} onChange={(e) => setMessage(e.target.value)} className="mt-2 block w-full rounded-lg border p-3" /></label><button disabled={busy} className="rounded-lg bg-primary-600 px-5 py-3 text-white">Send reply</button></form>
    </>}
  </div>;
}
