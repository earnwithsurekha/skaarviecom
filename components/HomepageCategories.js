'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Baby, ChevronDown, CookingPot, Dumbbell, Footprints, Heart, Laptop,
  Package, Shirt, ShoppingBag, ShoppingBasket, Smartphone,
} from 'lucide-react';

const icons = {
  'mobiles-tablets': Smartphone,
  fashion: Shirt,
  electronics: Laptop,
  'home-kitchen': CookingPot,
  'beauty-personal-care': Heart,
  footwear: Footprints,
  'bags-luggage': ShoppingBag,
  'bags-accessories': ShoppingBag,
  'kids-toys': Baby,
  'sports-fitness': Dumbbell,
  'daily-essentials': ShoppingBasket,
};

export default function HomepageCategories({ categories }) {
  const [expandedId, setExpandedId] = useState(null);
  const expanded = categories.find((category) => category.id === expandedId);

  if (!categories.length) return null;

  return (
    <nav aria-label="Shop by category" className="border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
      <div className="overflow-x-auto">
        <div className="mx-auto flex w-max min-w-full justify-start gap-2 px-4 py-3 lg:justify-center lg:px-8">
          {categories.map((category) => {
            const Icon = icons[category.slug] || Package;
            const hasChildren = category.children?.length > 0;
            return (
              <div key={category.id} className="w-24 flex-none text-center sm:w-28">
                <Link
                  href={`/products?${new URLSearchParams({ category: category.id })}`}
                  className="flex flex-col items-center gap-1 rounded-lg p-1 text-xs font-medium text-gray-800 hover:text-[#5422A6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5422A6] dark:text-gray-100 sm:text-sm"
                >
                  <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-purple-50 text-[#5422A6]">
                    {category.imageUrl ? (
                      <img src={category.imageUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Icon aria-hidden="true" className="h-6 w-6" />
                    )}
                  </span>
                  <span className="min-h-8 leading-4">{category.name}</span>
                </Link>
                {hasChildren && (
                  <button
                    type="button"
                    aria-label={`${expandedId === category.id ? 'Hide' : 'Show'} ${category.name} subcategories`}
                    aria-expanded={expandedId === category.id}
                    onClick={() => setExpandedId(expandedId === category.id ? null : category.id)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[#5422A6] hover:bg-purple-50"
                  >
                    Explore <ChevronDown aria-hidden="true" className={`h-3 w-3 ${expandedId === category.id ? 'rotate-180' : ''}`} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {expanded && expanded.children?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-700 lg:px-8">
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">{expanded.name}:</span>
          {expanded.children.map((child) => (
            <Link
              key={child.id}
              href={`/products?${new URLSearchParams({ category: child.id })}`}
              className="rounded-full bg-[#F7F7FA] px-3 py-1.5 text-sm text-gray-800 hover:text-[#5422A6] dark:bg-gray-700 dark:text-gray-100"
            >
              {child.name}
            </Link>
          ))}
        </div>
      )}
    </nav>
  );
}
