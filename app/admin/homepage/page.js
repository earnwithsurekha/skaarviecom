'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, Loader2, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';

export default function AdminHomepagePage() {
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editingKey, setEditingKey] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [results, setResults] = useState([]);
  const [pages, setPages] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) throw new Error('Please sign in as an administrator.');
        const response = await fetch('/api/admin/homepage-sections', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok || data.status !== 'success') throw new Error(data.message || 'Failed to load homepage sections');
        setSections(data.data.sections);
      } catch (loadError) {
        console.error('Homepage settings load error:', loadError);
        setError(loadError.message);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  useEffect(() => {
    if (!editingKey) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setSearchLoading(true);
        setSearchError('');
        const params = new URLSearchParams({ page: String(page), limit: '20', search: search.trim() });
        const response = await fetch(`/api/public/products?${params}`, { signal: controller.signal, cache: 'no-store' });
        const data = await response.json();
        if (!response.ok || data.status !== 'success') throw new Error(data.message || 'Failed to search products');
        setResults(data.data.products);
        setPages(data.data.pagination.totalPages);
      } catch (searchFailure) {
        if (searchFailure.name !== 'AbortError') {
          console.error('Homepage product search error:', searchFailure);
          setSearchError('Unable to search products. Please try again.');
        }
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [editingKey, search, page]);

  const updateSection = (key, update) => setSections((current) => current.map((section) => (
    section.key === key ? { ...section, ...update } : section
  )));

  const moveSection = (index, direction) => {
    setSections((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  };

  const selectProduct = (section, product) => {
    if (section.productIds.length >= 20) {
      toast.error('A section can contain at most 20 assigned products.');
      return;
    }
    updateSection(section.key, {
      productIds: [...section.productIds, product.id],
      assignedProducts: [...section.assignedProducts, { id: product.id, name: product.name }],
    });
  };

  const removeProduct = (section, productId) => updateSection(section.key, {
    productIds: section.productIds.filter((id) => id !== productId),
    assignedProducts: section.assignedProducts.filter((product) => product.id !== productId),
  });

  const moveProduct = (section, index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= section.productIds.length) return;
    const productIds = [...section.productIds];
    const assignedProducts = [...section.assignedProducts];
    [productIds[index], productIds[target]] = [productIds[target], productIds[index]];
    [assignedProducts[index], assignedProducts[target]] = [assignedProducts[target], assignedProducts[index]];
    updateSection(section.key, { productIds, assignedProducts });
  };

  const save = async () => {
    try {
      setSaving(true);
      const token = localStorage.getItem('token');
      if (!token) throw new Error('Please sign in as an administrator.');
      const response = await fetch('/api/admin/homepage-sections', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sections: sections.map(({ key, visible, productIds }) => ({ key, visible, productIds })) }),
      });
      const data = await response.json();
      if (!response.ok || data.status !== 'success') throw new Error(data.message || 'Failed to save homepage sections');
      toast.success('Homepage sections saved');
    } catch (saveError) {
      console.error('Homepage settings save error:', saveError);
      toast.error(saveError.message || 'Failed to save homepage sections');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex justify-center p-16"><Loader2 aria-label="Loading homepage settings" className="h-8 w-8 animate-spin" /></div>;
  if (error) return <p role="alert" className="p-6 text-red-600">{error}</p>;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Homepage Sections</h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">Reorder product collections, hide sections and choose products. Header and footer remain fixed.</p>
        </div>
        <button type="button" onClick={save} disabled={saving} className="bg-[#5422A6] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Product sections use automatic selections until products are assigned. Trending uses product views or the trending flag; best sellers use recorded sales.
      </p>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        The storefront places category navigation and all active configured banners first, featured categories after the first product collection,
        and a combined seller/reseller panel before support. Visibility settings still apply. Empty collections are hidden;
        automatic previews show up to six products not already shown, while assigned products keep their full selection and order.
        The first six root categories in category sort order are featured; the navigation shows the first five plus All Categories.
        Both shopping and partner-registration banners are shown in their configured order and schedule.
      </p>
      <div className="space-y-3">
        {sections.map((section, index) => (
          <section key={section.key} className="border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <div className="flex flex-wrap items-center gap-3">
              <span className="w-6 text-sm font-bold text-gray-500">{index + 1}</span>
              <h2 className="min-w-0 flex-1 font-bold">{section.title}</h2>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={section.visible} onChange={(event) => updateSection(section.key, { visible: event.target.checked })} />
                Visible
              </label>
              <button type="button" aria-label={`Move ${section.title} up`} disabled={index === 0} onClick={() => moveSection(index, -1)} className="border p-2 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" aria-label={`Move ${section.title} down`} disabled={index === sections.length - 1} onClick={() => moveSection(index, 1)} className="border p-2 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            </div>
            {section.type === 'banners' && <Link href="/admin/banners" className="mt-3 inline-block text-sm font-semibold text-[#5422A6] dark:text-purple-300">Manage banners</Link>}
            {(section.type === 'categories' || section.type === 'category_grid') && <Link href="/admin/categories" className="mt-3 inline-block text-sm font-semibold text-[#5422A6] dark:text-purple-300">Manage categories</Link>}
            {section.type === 'products' && (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  <span>{section.productIds.length ? `${section.productIds.length} assigned` : 'Automatic selection'}</span>
                  <button type="button" className="font-semibold text-[#5422A6] dark:text-purple-300" onClick={() => {
                    setEditingKey(editingKey === section.key ? null : section.key);
                    setSearch('');
                    setPage(1);
                    setResults([]);
                  }}>{editingKey === section.key ? 'Close products' : 'Manage products'}</button>
                  {section.productIds.length > 0 && <button type="button" className="text-gray-600 underline dark:text-gray-300" onClick={() => updateSection(section.key, { productIds: [], assignedProducts: [] })}>Use automatic selection</button>}
                </div>
                {editingKey === section.key && (
                  <div className="mt-4 space-y-4 border-t pt-4 dark:border-gray-700">
                    {section.assignedProducts.length > 0 && (
                      <div>
                        <h3 className="mb-2 text-sm font-semibold">Assigned products</h3>
                        <ul className="space-y-2">
                          {section.assignedProducts.map((product, productIndex) => (
                            <li key={product.id} className="flex items-center gap-2 text-sm">
                              <span className="min-w-0 flex-1">{product.name || 'Unavailable product'}</span>
                              <button type="button" aria-label={`Move ${product.name || 'product'} up`} disabled={productIndex === 0} onClick={() => moveProduct(section, productIndex, -1)} className="p-1 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                              <button type="button" aria-label={`Move ${product.name || 'product'} down`} disabled={productIndex === section.productIds.length - 1} onClick={() => moveProduct(section, productIndex, 1)} className="p-1 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                              <button type="button" aria-label={`Remove ${product.name || 'product'}`} onClick={() => removeProduct(section, product.id)} className="p-1 text-red-600"><X className="h-4 w-4" /></button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <label className="block text-sm font-semibold" htmlFor={`search-${section.key}`}>Find approved products</label>
                    <div className="flex items-center gap-2 border px-3 dark:border-gray-600">
                      <Search aria-hidden="true" className="h-4 w-4" />
                      <input id={`search-${section.key}`} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="w-full bg-transparent py-2 text-sm outline-none" placeholder="Search products" />
                    </div>
                    {searchError && <p role="alert" className="text-sm text-red-600">{searchError}</p>}
                    {searchLoading ? <p className="text-sm">Loading products...</p> : (
                      <ul className="space-y-2">
                        {results.map((product) => (
                          <li key={product.id} className="flex items-center justify-between gap-3 text-sm">
                            <span>{product.name}</span>
                            <button type="button" disabled={section.productIds.includes(product.id)} onClick={() => selectProduct(section, product)} className="font-semibold text-[#5422A6] disabled:opacity-40 dark:text-purple-300">
                              {section.productIds.includes(product.id) ? 'Added' : 'Add'}
                            </button>
                          </li>
                        ))}
                        {!searchError && results.length === 0 && <li className="text-sm text-gray-500">No products found.</li>}
                      </ul>
                    )}
                    {pages > 1 && <div className="flex items-center gap-3 text-sm">
                      <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="underline disabled:opacity-30">Previous</button>
                      <span>Page {page} of {pages}</span>
                      <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="underline disabled:opacity-30">Next</button>
                    </div>}
                  </div>
                )}
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
