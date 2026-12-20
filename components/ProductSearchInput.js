'use client';

import { useId, useState } from 'react';
import { getProductSuggestions } from '@/lib/productSearch.mjs';

export default function ProductSearchInput({ products, value, onChange, ...inputProps }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const suggestions = getProductSuggestions(products, value);
  const visible = open && suggestions.length > 0;

  const select = (product) => {
    onChange(product.name || product.productName);
    setOpen(false);
    setActiveIndex(-1);
  };

  return (
    <div className="relative w-full">
      <input
        {...inputProps}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => { setOpen(false); setActiveIndex(-1); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false);
            setActiveIndex(-1);
          } else if (event.key === 'ArrowDown' && suggestions.length) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => (index + 1) % suggestions.length);
          } else if (event.key === 'ArrowUp' && suggestions.length) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
          } else if (event.key === 'Enter' && visible && activeIndex >= 0 && activeIndex < suggestions.length) {
            event.preventDefault();
            select(suggestions[activeIndex]);
          }
        }}
        role="combobox"
        aria-label={inputProps['aria-label'] || 'Search products'}
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={visible ? listId : undefined}
        aria-activedescendant={visible && activeIndex >= 0 && activeIndex < suggestions.length ? `${listId}-${activeIndex}` : undefined}
        autoComplete="off"
      />
      {visible && (
        <ul id={listId} role="listbox" aria-label="Product suggestions" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-600 dark:bg-gray-800">
          {suggestions.map((product, index) => (
            <li
              key={product.id || product.productId || product.name || product.productName}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => select(product)}
              className={`cursor-pointer px-4 py-2 text-sm text-gray-900 dark:text-white ${index === activeIndex ? 'bg-purple-100 dark:bg-gray-700' : 'hover:bg-purple-50 dark:hover:bg-gray-700'}`}
            >
              {product.name || product.productName}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
