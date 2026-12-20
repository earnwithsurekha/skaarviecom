'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
export default function SiteContentPage() {
  const [documents, setDocuments] = useState([]);
  const [slug, setSlug] = useState('');
  const [content, setContent] = useState('');
  const [managementReference, setManagement] = useState('');
  const [legalReference, setLegal] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    const response = await api.get('/api/admin/site/documents'); setDocuments(response.data.data);
  }
  useEffect(() => { load().catch((error) => setMessage(error.response?.data?.message || 'Unable to load documents.')); }, []);
  async function save(action) {
    setBusy(true); setMessage('');
    try {
      const response = await api.put(`/api/admin/site/documents/${slug}`, { content, action, managementReference, legalReference });
      setMessage(response.data.message); await load();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to save document.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-4xl space-y-5 p-5 text-gray-900"><h1 className="text-2xl font-bold">Site Content & Legal Approvals</h1>
    <p>Prepare documents separately. Publication requires references to actual management and legal approvals; entering references does not constitute legal review.</p>
    <label className="grid gap-2">Document<select value={slug} className="rounded border p-3" onChange={(event) => {
      const value = event.target.value; const document = documents.find((item) => item.slug === value);
      setSlug(value); setContent(document?.draft_body || ''); setManagement(''); setLegal('');
    }}><option value="">Select a document</option>{documents.map((document) => <option key={document.slug} value={document.slug}>{document.title} {document.published_at ? '(published)' : '(unpublished)'}</option>)}</select></label>
    {slug === 'company-profile' && <p className="break-words text-sm">JSON fields: legalName, address, email, phone, socialLinks (an array of objects with label and url). Supported labels: Facebook, Instagram, X, LinkedIn, YouTube, WhatsApp. Supply only verified business details.</p>}
    <label className="grid gap-2">Draft content<textarea rows={14} className="rounded border p-3" value={content} onChange={(event) => setContent(event.target.value)} /></label>
    <label className="grid gap-2">Management approval reference<input className="rounded border p-3" value={managementReference} onChange={(event) => setManagement(event.target.value)} /></label>
    <label className="grid gap-2">Legal adviser approval reference<input className="rounded border p-3" value={legalReference} onChange={(event) => setLegal(event.target.value)} /></label>
    <div className="flex flex-wrap gap-3"><button disabled={!slug || busy} className="rounded border p-3" onClick={() => save('draft')}>Save draft</button><button disabled={!slug || busy} className="rounded bg-primary-600 p-3 text-white" onClick={() => save('publish')}>Publish approved content</button></div>
    {message && <p role="status">{message}</p>}
  </main>;
}
