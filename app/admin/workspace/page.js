'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
const destinations = { customers: 'customers', orders: 'orders', inventory: 'inventory', support: 'support', notifications: 'notifications',
  reports: 'reports', settlements: 'settlements', withdrawals: 'withdrawals', wallets: 'wallets', products: 'products',
  'product-reviews': 'product-reviews', categories: 'categories', banners: 'banners', 'homepage-sections': 'homepage',
  'demand-analytics': 'demand-analytics', returns: 'returns', replacements: 'replacements' };
export default function WorkspacePage() {
  const [access, setAccess] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/api/admin/access').then(({ data }) => setAccess(data.data)).catch((err) => setError(err.response?.data?.message || 'Unable to verify access')); }, []);
  return <div className="space-y-5" style={{ color: 'rgb(var(--color-text))' }}><h1 className="text-2xl font-bold">Admin Workspace</h1>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {access && <><p>Signed in as {access.role}. Only assigned modules are available.</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {(access.superAdmin ? Object.keys(destinations) : access.permissions).map((permission) => destinations[permission] && <Link className="rounded-xl border p-5 capitalize hover:border-primary-500" key={permission} href={`/admin/${destinations[permission]}`}>{permission.replaceAll('-', ' ')}</Link>)}
    </div></>}
  </div>;
}
