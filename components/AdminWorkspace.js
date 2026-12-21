'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import Link from 'next/link';

const definitions = {
  customers: { title: 'Customer Management', key: 'customers', columns: ['full_name','email','mobile','city','state','total_orders','total_spent','is_active'] },
  inventory: { title: 'Inventory Monitoring', key: 'products', columns: ['name','sku','company_name','status','stock_quantity','low_stock_threshold','variant_stock'] },
  staff: { title: 'Role-Based Staff Access', key: 'staff', columns: ['full_name','email','mobile','staff_role','is_active'] },
  coupons: { title: 'Coupons & Offers', key: 'coupons', columns: ['code','discount_type','discount_value','minimum_spend','expires_at','is_active'] },
  notifications: { title: 'Notifications', key: 'notifications', columns: ['email','title','message','priority','is_read','created_at'] },
  activity: { title: 'Admin Activity Logs', key: 'logs', columns: ['actor_id','actor_role','method','path','response_status','created_at'] },
};
const emptyForm = {
  customers: { full_name: '', city: '', state: '', address: '', pincode: '' },
  staff: { full_name: '', email: '', mobile: '', password: '', staff_role: 'Operations', is_active: true },
  coupons: { code: '', discount_type: 'fixed', discount_value: '', minimum_spend: 0, expires_at: '', is_active: false },
  notifications: { email: '', title: '', message: '', priority: 'normal' },
};
const fields = {
  customers: ['full_name','city','state','address','pincode'],
  staff: ['full_name','email','mobile','password','staff_role'],
  coupons: ['code','discount_type','discount_value','minimum_spend','expires_at'],
  notifications: ['email','title','message','priority'],
};
const options = { staff_role: ['Operations','Finance','Catalogue','Support'], discount_type: ['fixed','percentage'], priority: ['low','normal','high','urgent'] };
const label = (key) => key.replaceAll('_', ' ');
const cell = (key, value) => {
  if (value === null || value === undefined) return 'Not recorded';
  if (['is_active','is_read'].includes(key)) return value ? 'Yes' : 'No';
  if (['created_at','expires_at'].includes(key)) return new Date(value).toLocaleString('en-IN');
  if (key === 'response_status' && Number(value) === 0) return 'Pending completion';
  return String(value);
};

export default function AdminWorkspace({ mode }) {
  const config = definitions[mode];
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm[mode] || {});
  const [canManage, setCanManage] = useState(false);
  async function load(signal) {
    try {
      setLoading(true);
      const response = await api.get(`/api/admin/${mode}`, { signal, params: { page, limit: 20, search, ...(mode === 'inventory' && { status: filter }) } });
      if (signal?.aborted) return;
      setRows(response.data.data[config.key]);
      setTotal(response.data.data.pagination.total);
      setError('');
    } catch (err) { if (!signal?.aborted) setError(err.response?.data?.message || 'Unable to load this admin module'); }
    finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => {
    let current = true;
    api.get('/api/admin/access').then(({ data }) => {
      if (current) setCanManage(data.data.superAdmin || data.data.role !== 'Support');
    }).catch((err) => { if (current) setError(err.response?.data?.message || 'Unable to verify permissions'); });
    return () => { current = false; };
  }, []);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [mode, page, search, filter]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const payload = { ...form };
      if (mode === 'staff' && editing && !payload.password) delete payload.password;
      if (mode === 'staff' && editing) { delete payload.email; delete payload.mobile; delete payload.full_name; }
      if (mode === 'coupons') {
        payload.discount_value = Number(payload.discount_value);
        payload.minimum_spend = Number(payload.minimum_spend);
        payload.expires_at = payload.expires_at ? new Date(payload.expires_at).toISOString() : null;
      }
      if (editing) await api[mode === 'coupons' ? 'put' : 'patch'](`/api/admin/${mode}/${editing}`, payload);
      else await api.post(`/api/admin/${mode}`, payload);
      toast.success(mode === 'notifications' ? 'In-app notification sent' : 'Saved');
      setEditing(null);
      setForm(emptyForm[mode]);
      await load();
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to save'); }
    finally { setBusy(false); }
  }
  async function action(row) {
    if (!window.confirm(mode === 'notifications' ? 'Remove this notification from the recipient inbox?' : `${row.is_active ? 'Disable' : 'Enable'} this customer account?`)) return;
    setBusy(true);
    try {
      if (mode === 'customers') await api.patch(`/api/admin/customers/${row.id}`, { is_active: !row.is_active });
      if (mode === 'notifications') await api.delete(`/api/admin/notifications/${row.id}`);
      toast.success('Updated');
      await load();
    } catch (err) { toast.error(err.response?.data?.message || 'Unable to update'); }
    finally { setBusy(false); }
  }
  function edit(row) {
    setEditing(row.id);
    const next = Object.fromEntries(Object.keys(emptyForm[mode]).map((key) => [key, row[key] ?? emptyForm[mode][key]]));
    next.is_active = Boolean(row.is_active);
    if (mode === 'staff') next.password = '';
    if (mode === 'coupons') next.expires_at = row.expires_at ? new Date(new Date(row.expires_at).getTime() - new Date(row.expires_at).getTimezoneOffset() * 60000).toISOString().slice(0,16) : '';
    setForm(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  return <div className="mx-auto max-w-7xl space-y-5" style={{ color: 'rgb(var(--color-text))' }}>
    <h1 className="text-2xl font-bold">{config.title}</h1>
    {mode === 'coupons' && <p>Discounts apply to merchandise only and are funded by the platform. Existing seller and reseller earnings are unchanged. Disable an offer to stop new use; past orders retain their discount.</p>}
    {mode === 'staff' && <p>Only administrators manage staff. Permissions are checked live on every backend request. Staff sign in at <Link href="/login/staff" className="underline">Staff login</Link>.</p>}
    {mode === 'inventory' && <p>Recorded product and variant stock; no fabricated reserved-stock estimate. Seller inventory editing remains in the seller portal.</p>}
    {mode === 'notifications' && <p>Send a targeted in-app message to an active account. This does not send email, SMS or push notifications.</p>}
    {mode === 'activity' && <p>Persistent records of admin/staff changes and report exports. Passwords, tokens and request bodies are never recorded.</p>}
    {fields[mode] && (mode !== 'customers' || editing) && <form onSubmit={save} className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
      <h2 className="font-semibold sm:col-span-2">{editing ? 'Edit' : 'Create'} {mode === 'staff' ? 'staff account' : mode === 'coupons' ? 'coupon' : mode === 'customers' ? 'customer profile' : 'in-app notification'}</h2>
      {fields[mode].map((key) => <label key={key} className="grid gap-1 text-sm capitalize">{label(key)}
        {options[key] ? <select className="rounded border bg-transparent p-3" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>{options[key].map((o) => <option key={o}>{o}</option>)}</select> :
          <input className="min-w-0 rounded border bg-transparent p-3" readOnly={Boolean(mode === 'staff' && editing && ['email','mobile','full_name'].includes(key))}
            type={key === 'password' ? 'password' : key === 'email' ? 'email' : key === 'mobile' ? 'tel' : key === 'expires_at' ? 'datetime-local' : ['discount_value','minimum_spend'].includes(key) ? 'number' : 'text'}
            min={key === 'discount_value' ? '0.01' : 0} step="0.01" minLength={key === 'password' ? 12 : undefined}
            maxLength={key === 'password' ? 72 : key === 'mobile' ? 10 : key === 'pincode' ? 6 : key === 'message' ? 10000 : key === 'address' ? 2000 : key === 'code' ? 40 : 255}
            autoComplete={key === 'password' ? 'new-password' : undefined}
            required={key !== 'expires_at' && !(key === 'password' && editing) && !(mode === 'customers' && key !== 'full_name')}
            value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
      </label>)}
      {['staff','coupons'].includes(mode) && <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />Active</label>}
      <div className="flex flex-wrap gap-3 sm:col-span-2"><button disabled={busy} className="rounded bg-primary-600 px-5 py-3 text-white">{busy ? 'Saving...' : 'Save'}</button>
        {editing && <button type="button" onClick={() => { setEditing(null); setForm(emptyForm[mode]); }} className="rounded border px-5 py-3">Cancel editing</button>}</div>
    </form>}
    <div className="flex flex-wrap gap-3"><input aria-label="Search" placeholder="Search" className="min-w-0 flex-1 rounded border bg-transparent p-3" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      {mode === 'inventory' && <select aria-label="Stock filter" className="rounded border bg-transparent p-3" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}><option value="all">All stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select>}
      <button onClick={() => load()} disabled={loading} className="rounded border px-4 py-3">Refresh</button></div>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {loading ? <p role="status">Loading...</p> : !error && <><div className="overflow-x-auto rounded-xl border"><table className="w-full text-left text-sm">
      <thead><tr>{config.columns.map((key) => <th key={key} className="whitespace-nowrap p-3 capitalize">{label(key)}</th>)}{mode !== 'activity' && <th className="p-3">Actions</th>}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} className="border-t">{config.columns.map((key) => <td key={key} className="max-w-xs break-words p-3">{cell(key, row[key])}</td>)}
        {mode !== 'activity' && <td className="p-3">{['staff','coupons'].includes(mode) ? <button disabled={busy} className="underline" onClick={() => edit(row)}>Edit</button> :
          mode === 'inventory' ? <Link className="underline" href="/admin/products">Products</Link> :
            canManage && <div className="flex flex-wrap gap-3">{mode === 'customers' && <button disabled={busy} className="underline" onClick={() => edit(row)}>Edit profile</button>}<button disabled={busy} className="underline" onClick={() => action(row)}>{mode === 'customers' ? row.is_active ? 'Disable' : 'Enable' : 'Remove'}</button></div>}</td>}
      </tr>)}</tbody></table></div>{rows.length === 0 && <p>No matching records.</p>}
      <div className="flex flex-wrap items-center gap-4"><button disabled={page === 1} onClick={() => setPage(page - 1)} className="rounded border px-4 py-2">Previous</button><span>Page {page} of {Math.max(1, Math.ceil(total / 20))} ({total} records)</span><button disabled={page * 20 >= total} onClick={() => setPage(page + 1)} className="rounded border px-4 py-2">Next</button></div>
    </>}
  </div>;
}
