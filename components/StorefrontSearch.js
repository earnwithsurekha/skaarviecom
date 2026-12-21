'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';

export default function StorefrontSearch({ value, onChange }) {
  const [query, setQuery] = useState(value || '');
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [open, setOpen] = useState(false);
  const [categoryError, setCategoryError] = useState(false);
  const [productError, setProductError] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (value !== undefined) setQuery(value);
  }, [value]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/public/categories', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load categories');
        const result = await response.json();
        if (result.status !== 'success') throw new Error('Unable to load categories');
        setCategories(result.data?.allCategories || []);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          console.error('Category suggestions error:', err);
          setCategoryError(true);
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setProducts([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/public/products?${new URLSearchParams({ search: term, limit: '5' })}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Unable to load product suggestions');
        const result = await response.json();
        if (result.status !== 'success') throw new Error('Unable to load product suggestions');
        setProducts(result.data?.products || []);
        setProductError(false);
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error('Product suggestions error:', err);
          setProducts([]);
          setProductError(true);
        }
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    const dismiss = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  const matches = query.trim()
    ? categories.filter((category) => category.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 5)
    : [];

  const submit = (event) => {
    event.preventDefault();
    setOpen(false);
    if (!onChange) window.location.assign(`/?${new URLSearchParams({ search: query.trim() })}`);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={submit} role="search" className="flex h-11 overflow-hidden rounded-xl border border-[#ded7e8] bg-[#F7F7FA] transition-shadow focus-within:border-[#5422A6] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#5422A6]">
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            onChange?.(event.target.value);
            setProducts([]);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}
          placeholder="Search products, categories and brands"
          aria-label="Search products, categories and brands"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent px-4 text-sm text-[#171717] outline-none"
        />
        <button type="submit" aria-label="Search" className="grid w-12 place-items-center rounded-none bg-[#FF9100] text-[#171717] hover:bg-orange-400">
          <Search className="h-5 w-5" />
        </button>
      </form>
      {open && query.trim() && (matches.length > 0 || products.length > 0 || categoryError || productError) && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-white py-2 shadow-lg">
          {matches.length > 0 && <p className="px-4 py-1 text-xs font-semibold uppercase text-gray-500">Categories</p>}
          {matches.map((category) => (
            <a key={category.id} href={`/?${new URLSearchParams({ category: category.id })}`} className="block px-4 py-2 text-sm text-[#171717] hover:bg-purple-50">
              {category.name}
            </a>
          ))}
          {products.length > 0 && <p className="px-4 py-1 text-xs font-semibold uppercase text-gray-500">Products</p>}
          {products.map((product) => (
            <Link key={product.id} href={`/products/${product.id}`} onClick={() => setOpen(false)} className="block px-4 py-2 text-sm text-[#171717] hover:bg-purple-50">
              {product.name}{product.brand_name ? ` · ${product.brand_name}` : ''}
            </Link>
          ))}
          {(categoryError || productError) && <p role="status" className="px-4 py-2 text-sm text-red-700">Some suggestions are temporarily unavailable.</p>}
        </div>
      )}
    </div>
  );
}
