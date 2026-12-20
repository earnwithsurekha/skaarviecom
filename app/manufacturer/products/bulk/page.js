'use client';

import { useEffect, useState } from 'react';
import Papa from 'papaparse';
import Link from 'next/link';
import api from '@/lib/api';

const columns = ['name', 'categoryId', 'sku', 'costPrice', 'stockQuantity', 'weight', 'brandName', 'description', 'deliveryDays', 'shippingCharges'];
export default function BulkProductsPage() {
  const [rows, setRows] = useState([]);
  const [results, setResults] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState(false);
  async function parse(file) {
    setRows([]); setResults([]); setError(''); setImported(false);
    if (!file) return;
    if (file.size > 1024 * 1024) { setError('CSV must be no larger than 1MB'); return; }
    try {
      const result = Papa.parse(await file.text(), { header: true, skipEmptyLines: 'greedy', transformHeader: (v) => v.trim() });
      if (result.errors.length) { setError(`Invalid CSV: ${result.errors[0].message}`); return; }
      if (!result.data.length || result.data.length > 100) { setError('Upload between 1 and 100 products per CSV'); return; }
      if (result.meta.fields.some((v) => !columns.includes(v)) || ['name', 'categoryId', 'costPrice', 'weight'].some((v) => !result.meta.fields.includes(v))) {
        setError('Use the template headers. name, categoryId, costPrice and weight are required.'); return;
      }
      setRows(result.data);
    } catch (err) { setError('Unable to read CSV file'); }
  }
  async function upload() {
    setBusy(true); setResults([]); setImported(true);
    for (let index = 0; index < rows.length; index++) {
      const row = Object.fromEntries(Object.entries(rows[index]).filter(([, value]) => value !== ''));
      try {
        const response = await api.post('/api/products', { ...row, status: 'draft' });
        setResults((previous) => [...previous, { row: index + 2, name: row.name, id: response.data.data.product.id }]);
      } catch (err) {
        const details = err.response?.data;
        setResults((previous) => [...previous, { row: index + 2, name: row.name, error: details?.errors?.map((e) => e.msg).join('; ') || details?.message || 'Import failed; verify product list before retrying' }]);
      }
    }
    setBusy(false);
  }
  function template() {
    const blob = new Blob([`${columns.join(',')}\r\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = 'skaarvi-products.csv'; a.click(); URL.revokeObjectURL(url);
  }
  return <div className="mx-auto max-w-5xl space-y-5" style={{ color: 'rgb(var(--color-text))' }}>
    <h1 className="text-2xl font-bold">Bulk Product Upload</h1>
    <p>Import up to 100 new products as drafts. Each row uses the same validation, SKU uniqueness and platform-controlled pricing as the product editor. Successful rows stay saved if other rows fail.</p>
    <p>Add high-quality images and any required sizes/colours in the editor, then submit for admin approval. CSV cannot approve products or set commission margins.</p>
    <button onClick={template} className="rounded border px-4 py-2">Download CSV template</button>
    <p className="text-sm">Use category IDs from the list below. Weight is in kg; deliveryDays is a whole number.</p>
    <CategoryIds />
    <input aria-label="Product CSV" type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => parse(e.target.files[0])} />
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {rows.length > 0 && <p>{rows.length} products ready. First product: {rows[0].name}</p>}
    <button onClick={upload} disabled={busy || imported || !rows.length} className="rounded bg-primary-600 px-5 py-3 text-white disabled:opacity-50">{busy ? 'Importing...' : 'Import drafts'}</button>
    <div className="space-y-3">{results.map((r) => <div key={r.row} className="rounded border p-4"><strong>CSV row {r.row}: {r.name}</strong>{r.error ? <p className="text-red-600">{r.error}</p> : <p>Draft saved. <Link className="text-primary-600 underline" href={`/manufacturer/products/add?id=${r.id}`}>Add images and submit for approval</Link></p>}</div>)}</div>
    <Link href="/manufacturer/products" className="block text-primary-600 underline">Back to products</Link>
  </div>;
}

function CategoryIds() {
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/api/categories').then((response) => setCategories(response.data.data.allCategories))
      .catch((err) => setError(err.response?.data?.message || 'Unable to load category IDs'));
  }, []);
  return <details className="rounded border p-3"><summary>Category IDs</summary>{error && <p role="alert">{error}</p>}{categories.map((c) => <p className="break-all py-1 text-sm" key={c.id}>{c.name}: {c.id}</p>)}</details>;
}
