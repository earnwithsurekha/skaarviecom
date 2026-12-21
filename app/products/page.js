'use client';

import ProductListing from '@/components/product/ProductListing';
import PublicHeader from '@/components/PublicHeader';
import Footer from '@/components/Footer';

export default function ProductsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F7FA] dark:bg-gray-900">
      <PublicHeader />
      <ProductListing storefront />
      <Footer />
    </div>
  );
}
