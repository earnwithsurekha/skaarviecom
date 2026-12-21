'use client';

import Link from 'next/link';
import {
  Baby, CookingPot, Dumbbell, Footprints, Heart, Laptop, LayoutGrid,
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

export const getCategoryIcon = (slug) => icons[slug] || Package;

export default function HomepageCategories({ categories }) {
  return (
    <nav aria-label="Shop by category" className="border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
      <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-1 lg:px-8">
        <Link href="/products" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#5422A6] hover:bg-purple-50 dark:text-purple-300 dark:hover:bg-gray-700">
          <LayoutGrid aria-hidden="true" className="h-4 w-4" /> All Categories
        </Link>
        {categories.slice(0, 5).map((category) => (
          <Link key={category.id} href={`/products?${new URLSearchParams({ category: category.id })}`}
            className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-purple-50 hover:text-[#5422A6] dark:text-gray-200 dark:hover:bg-gray-700">
            {category.name}
          </Link>
        ))}
      </div>
    </nav>
  );
}
