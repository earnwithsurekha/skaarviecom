'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
const tabs = { revenue: 'Revenue', sales: 'Sales', growth: 'Growth', 'product-demand': 'Product Demand', gst: 'GST / Recorded Sales', financial: 'Financial Ledger' };
export default function ReportsPage() {
  const [kind, setKind] = useState('revenue');
  const [groupBy, setGroupBy] = useState('product');
  const [period, setPeriod] = useState('daily');
  const [dates, setDates] = useState({ startDate: new Date(Date.now() - 30 * 86400000).toISOString().slice(0,10), endDate: new Date().toISOString().slice(0,10) });
  const [rows, setRows] = useState([]);
  const [columns, setColumns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const params = () => ({ ...dates, groupBy, period });
  useEffect(() => { setPage(1); }, [kind, groupBy, period, dates]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    api.get(`/api/admin/reports/${kind}`, { params: { ...params(), limit: 100, offset: (page - 1) * 100 } }).then(({ data }) => {
      if (current) { setRows(data.data); setColumns(data.columns || Object.keys(data.data[0] || {})); setError(''); }
    }).catch((err) => { if (current) setError(err.response?.data?.message || 'Unable to load report'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [kind, groupBy, period, dates, page]);
  async function download() {
    setExporting(true);
    try {
      const response = await fetch(`/api/admin/reports/export?${new URLSearchParams({ ...params(), report: kind })}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, cache: 'no-store',
      });
      if (!response.ok) throw new Error((await response.json()).message || 'Unable to export report');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url; link.download = `${kind}-${dates.startDate}-${dates.endDate}.csv`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      toast.success('CSV downloaded');
    } catch (err) { toast.error(err.message || 'Unable to export report'); }
    finally { setExporting(false); }
  }
  return <div className="mx-auto max-w-7xl space-y-5" style={{ color: 'rgb(var(--color-text))' }}><h1 className="text-2xl font-bold">Sales, GST & Financial Reports</h1>
    <p>Recorded data only; cancelled/returned orders are excluded from sales reports. The financial ledger retains all payment statuses. CSV exports open in Excel.</p>
    <div className="flex flex-wrap gap-2">{Object.entries(tabs).map(([key, title]) => <button key={key} onClick={() => setKind(key)} aria-pressed={kind === key} className={`rounded border px-4 py-3 ${kind === key ? 'bg-primary-600 text-white' : ''}`}>{title}</button>)}</div>
    <div className="flex flex-wrap items-end gap-4"><label className="grid gap-1 text-sm">From<input aria-label="From date" className="rounded border bg-transparent p-3" type="date" value={dates.startDate} onChange={(e) => setDates({ ...dates, startDate: e.target.value })} /></label>
      <label className="grid gap-1 text-sm">To<input aria-label="To date" className="rounded border bg-transparent p-3" type="date" value={dates.endDate} onChange={(e) => setDates({ ...dates, endDate: e.target.value })} /></label>
      {kind === 'sales' && <select aria-label="Sales grouping" className="rounded border bg-transparent p-3" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>{['product','manufacturer','reseller'].map((g) => <option key={g}>{g}</option>)}</select>}
      {['revenue','growth'].includes(kind) && <select aria-label="Period" className="rounded border bg-transparent p-3" value={period} onChange={(e) => setPeriod(e.target.value)}>{['daily','weekly','monthly','annual'].map((p) => <option key={p}>{p}</option>)}</select>}
      <button disabled={loading || exporting || Boolean(error)} className="rounded bg-primary-600 px-5 py-3 text-white" onClick={download}>{exporting ? 'Exporting...' : 'Download CSV'}</button></div>
    {kind === 'gst' && <p role="note" className="rounded border border-amber-500 p-4">GST rates and CGST/SGST/IGST amounts were not recorded. These fields remain blank; this is not a GST filing report or a tax invoice.</p>}
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {loading ? <p role="status">Loading report...</p> : !error && <>{kind === 'revenue' && rows.length > 0 && <div className="h-64 min-w-0"><ResponsiveContainer width="100%" height="100%"><AreaChart data={rows}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" /><YAxis /><Tooltip /><Area dataKey="totalRevenue" stroke="#7c3aed" fill="#ddd6fe" /></AreaChart></ResponsiveContainer></div>}
      <div className="overflow-x-auto rounded-xl border"><table className="w-full text-left text-sm"><thead><tr>{columns.map((key) => <th className="whitespace-nowrap p-3" key={key}>{key}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-t">{columns.map((key) => <td className="max-w-xs break-words p-3" key={key}>{row[key] === null || row[key] === undefined ? 'Not recorded' : String(row[key])}</td>)}</tr>)}</tbody></table></div>
      {!rows.length && <p>No recorded data for this range.</p>}<div className="flex flex-wrap items-center gap-4"><button className="rounded border px-4 py-2" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} (100 rows per page)</span><button className="rounded border px-4 py-2" disabled={rows.length < 100} onClick={() => setPage(page + 1)}>Next</button></div>
    </>}
  </div>;
}
