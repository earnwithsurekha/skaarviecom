'use client';

import { useEffect, useState } from 'react';
import { Search, Loader2, Package, Filter, X } from 'lucide-react';
import ProductCard from '@/components/product/ProductCard';
import ProductSearchInput from '@/components/ProductSearchInput';

const initialFilters = {
  category: '', brand: '', size: '', color: '', minPrice: '', maxPrice: '',
  minRating: '', availability: '', minDiscount: '', sort: 'newest',
};
const fieldClass = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white';
const sortOptions = [
  ['newest', 'New Arrivals'],
  ['price_low', 'Price: Low to High'],
  ['price_high', 'Price: High to Low'],
  ['popular', 'Popularity'],
  ['rating', 'Customer Ratings'],
];

function FilterFields({ filters, categories, options, onChange, onClear }) {
  const root = categories.find((category) => category.id === filters.category || category.children?.some((child) => child.id === filters.category));
  const selectedChild = root?.children?.find((child) => child.id === filters.category);
  const select = (label, key, values, placeholder) => (
    <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
      {label}
      <select className={fieldClass} value={filters[key]} onChange={(event) => onChange(key, event.target.value)}>
        <option value="">{placeholder}</option>
        {values.map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>
  );
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-gray-900 dark:text-white">Filters</h2>
        <button type="button" onClick={onClear} className="text-sm font-medium text-[#5422A6] dark:text-purple-300">Clear all</button>
      </div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
        Category
        <select className={fieldClass} value={root?.id || ''} onChange={(event) => onChange('category', event.target.value)}>
          <option value="">All categories</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
        Subcategory
        <select className={fieldClass} disabled={!root?.children?.length} value={selectedChild?.id || ''} onChange={(event) => onChange('category', event.target.value || root.id)}>
          <option value="">All subcategories</option>
          {(root?.children || []).map((child) => <option key={child.id} value={child.id}>{child.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="text-sm font-medium text-gray-700 dark:text-gray-200">Price range (₹)</legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-gray-600 dark:text-gray-300">Minimum<input type="number" min="0" step="0.01" value={filters.minPrice} onChange={(event) => onChange('minPrice', event.target.value)} className={fieldClass} placeholder="Min" /></label>
          <label className="text-xs text-gray-600 dark:text-gray-300">Maximum<input type="number" min="0" step="0.01" value={filters.maxPrice} onChange={(event) => onChange('maxPrice', event.target.value)} className={fieldClass} placeholder="Max" /></label>
        </div>
      </fieldset>
      {select('Brand', 'brand', options.brands, 'All brands')}
      {select('Size', 'size', options.sizes, 'All sizes')}
      {select('Colour', 'color', options.colors, 'All colours')}
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
        Customer rating
        <select className={fieldClass} value={filters.minRating} onChange={(event) => onChange('minRating', event.target.value)}>
          <option value="">All ratings</option>
          {[4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars &amp; up</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
        Availability
        <select className={fieldClass} value={filters.availability} onChange={(event) => onChange('availability', event.target.value)}>
          <option value="">All products</option><option value="in_stock">In stock</option><option value="out_of_stock">Out of stock</option>
        </select>
      </label>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
        Minimum discount
        <select className={fieldClass} value={filters.minDiscount} onChange={(event) => onChange('minDiscount', event.target.value)}>
          <option value="">Any discount</option>
          {[10, 20, 30, 40, 50, 70].map((discount) => <option key={discount} value={discount}>{discount}% &amp; up</option>)}
        </select>
      </label>
    </div>
  );
}

export default function ProductListing({ storefront = false }) {
  const [filters, setFilters] = useState(initialFilters);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [ready, setReady] = useState(false);
  const [products, setProducts] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [options, setOptions] = useState({ brands: [], sizes: [], colors: [] });
  const [pagination, setPagination] = useState({ totalProducts: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setFilters((current) => ({ ...current, category: params.get('category') || '' }));
    setSearch(params.get('search') || '');
    setReady(true);
    const controller = new AbortController();
    const loadOptions = async () => {
      try {
        const [categoryResponse, optionResponse] = await Promise.all([
          fetch('/api/public/categories', { signal: controller.signal }),
          fetch('/api/public/product-filters', { signal: controller.signal }),
        ]);
        if (!categoryResponse.ok || !optionResponse.ok) throw new Error('Unable to load filter options');
        const [categoryData, optionData] = await Promise.all([categoryResponse.json(), optionResponse.json()]);
        if (categoryData.status !== 'success' || optionData.status !== 'success') throw new Error('Unable to load filter options');
        setCategories(categoryData.data.categories || []);
        setOptions(optionData.data);
      } catch (loadError) {
        if (loadError.name !== 'AbortError') {
          console.error('Product filter options error:', loadError);
          setOptionsError('Could not load filter options. Please refresh the page.');
        }
      }
    };
    loadOptions();
    return () => controller.abort();
  }, []);

  const invalidPrice = [filters.minPrice, filters.maxPrice].some((value) => value && !/^\d+(?:\.\d{1,2})?$/.test(value))
    || (filters.minPrice !== '' && filters.maxPrice !== '' && Number(filters.minPrice) > Number(filters.maxPrice))
    || [filters.minPrice, filters.maxPrice].some((value) => Number(value) > 9999999999);

  useEffect(() => {
    if (!ready || invalidPrice) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ page: String(page), limit: '24' });
        for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
        if (search.trim()) params.set('search', search.trim());
        const response = await fetch(`/api/public/products?${params}`, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok || result.status !== 'success') throw new Error(result.message || 'Unable to load products');
        setProducts(result.data.products.map((product) => ({
          ...product,
          imageUrl: /^(https?:\/\/|\/)/.test(product.primary_image || '') ? product.primary_image : null,
          sellingPrice: Number.parseFloat(product.selling_price) || 0,
          price: Number.parseFloat(product.selling_price) || 0,
          stock: product.stock_quantity ?? null,
        })));
        setPagination(result.data.pagination);
      } catch (fetchError) {
        if (fetchError.name !== 'AbortError') {
          console.error('Product listing error:', fetchError);
          setError('Could not load products. Please try again.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, search, page, ready, invalidPrice]);

  useEffect(() => {
    if (!ready || !search.trim()) { setSuggestions([]); return undefined; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ search: search.trim(), limit: '6' });
        const response = await fetch(`/api/public/products?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Unable to load search suggestions');
        const result = await response.json();
        if (result.status !== 'success') throw new Error('Unable to load search suggestions');
        setSuggestions(result.data.products);
      } catch (suggestionError) {
        if (suggestionError.name !== 'AbortError') {
          console.error('Product suggestions error:', suggestionError);
          setSuggestions([]);
        }
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, ready]);

  const changeFilter = (key, value) => { setFilters((current) => ({ ...current, [key]: value })); setPage(1); };
  const changeSearch = (value) => { setSearch(value); setPage(1); };
  const clearFilters = () => { setFilters(initialFilters); setSearch(''); setPage(1); };
  const filterFields = <FilterFields filters={filters} categories={categories} options={options} onChange={changeFilter} onClear={clearFilters} />;
  const flatCategories = categories.flatMap((category) => [category, ...(category.children || [])]);
  const title = flatCategories.find((category) => category.id === filters.category)?.name || 'All Products';
  return (
    <div className="min-w-0 flex-1 lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800 lg:block">{filterFields}</aside>
      <main className="min-w-0 flex-1 p-3 lg:p-8">
        <div className="relative max-w-2xl">
          <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-500" />
          <ProductSearchInput type="text" placeholder="Search products and brands" value={search} onChange={changeSearch} products={suggestions} className="h-12 w-full rounded-lg border border-gray-300 bg-white pl-10 pr-4 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
        </div>
        {!storefront && <div className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:hidden">
          {[{ id: '', name: 'All Products' }, ...flatCategories].map((category) => <button type="button" key={category.id} onClick={() => changeFilter('category', category.id)} className={`min-h-10 flex-none rounded-full border px-4 text-sm ${filters.category === category.id ? 'border-[#5422A6] bg-[#5422A6] text-white' : 'border-gray-300 bg-white text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'}`}>{category.name}</button>)}
        </div>}
        <div className="my-5 flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">{title}</h1><p className="text-sm text-gray-600 dark:text-gray-400">{pagination.totalProducts} products found</p></div>
          <div className="flex items-center gap-2">
            <label className="text-sm text-gray-700 dark:text-gray-200">Sort by <select aria-label="Sort products" value={filters.sort} onChange={(event) => changeFilter('sort', event.target.value)} className={`${fieldClass} ml-1 w-auto`}>{sortOptions.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
            <button type="button" onClick={() => setDrawer(true)} className="flex h-10 items-center gap-2 rounded-lg bg-[#5422A6] px-3 text-sm font-medium text-white lg:hidden"><Filter className="h-4 w-4" />Filters</button>
          </div>
        </div>
        {optionsError && <p role="alert" className="mb-4 text-sm text-red-600">{optionsError}</p>}
        {invalidPrice && <p role="alert" className="mb-4 text-sm text-red-600">Enter valid prices (up to two decimal places); minimum must not exceed maximum.</p>}
        {error && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}
        {loading && !invalidPrice && <div className="flex justify-center py-20" aria-label="Loading products"><Loader2 className="h-12 w-12 animate-spin text-[#5422A6]" /></div>}
        {!loading && !error && !invalidPrice && products.length === 0 && <div className="py-20 text-center"><Package className="mx-auto mb-4 h-16 w-16 text-gray-400" /><h2 className="font-semibold dark:text-white">No products found</h2><p className="text-gray-600 dark:text-gray-400">Try adjusting your filters or search.</p></div>}
        {!loading && !error && !invalidPrice && products.length > 0 &&
          <div className={`grid grid-cols-2 gap-2 sm:gap-4 ${storefront ? 'lg:grid-cols-3 xl:grid-cols-4' : 'lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'}`}>
            {products.map((product) => <ProductCard key={product.id} product={product} storefront={storefront} detailsBasePath={storefront ? undefined : '/customer/products'} />)}
          </div>}
        {!loading && !error && !invalidPrice && (pagination.totalPages > 1 || page > 1) &&
          <nav aria-label="Product pages" className="mt-6 flex items-center justify-center gap-4">
            <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded border px-3 py-2 text-sm dark:text-white disabled:opacity-40">Previous</button>
            <span className="text-sm text-gray-700 dark:text-gray-200">Page {page} of {Math.max(pagination.totalPages, 1)}</span>
            <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)} className="rounded border px-3 py-2 text-sm dark:text-white disabled:opacity-40">Next</button>
          </nav>}
      </main>
      {drawer && <>
        <button type="button" aria-label="Close product filters" onClick={() => setDrawer(false)} className="fixed inset-0 z-40 bg-black bg-opacity-50 lg:hidden" />
        <section role="dialog" aria-modal="true" aria-label="Product filters" className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-lg bg-white dark:bg-gray-800 lg:hidden">
          <div className="sticky top-0 flex justify-end border-b bg-white p-2 dark:border-gray-700 dark:bg-gray-800"><button type="button" aria-label="Close product filters" onClick={() => setDrawer(false)} className="p-2 dark:text-white"><X className="h-5 w-5" /></button></div>
          <div className="space-y-5 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{filterFields}<button type="button" onClick={() => setDrawer(false)} className="w-full rounded-lg bg-[#5422A6] py-3 font-semibold text-white">Show products</button></div>
        </section>
      </>}
    </div>
  );
}
