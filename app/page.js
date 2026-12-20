'use client';

import { useDeferredValue, useEffect, useState } from 'react';
import { Package, Loader2, ArrowRight, Headphones, ShoppingBag, Store } from 'lucide-react';
import Link from 'next/link';
import PublicHeader from '@/components/PublicHeader';
import Footer from '@/components/Footer';
import ProductCard from '@/components/product/ProductCard';
import HomepageBannerCarousel from '@/components/HomepageBannerCarousel';
import HomepageCategories from '@/components/HomepageCategories';

// Helper function to handle both S3 and local URLs
const getImageUrl = (imagePath) => {
  if (!imagePath) return null;
  // Already a full URL (S3)
  if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
    return imagePath;
  }
  // Legacy local path
  if (imagePath.startsWith('/')) {
    return imagePath;
  }
  return null;
};

export default function Home() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryTree, setCategoryTree] = useState([]);
  const [categoriesError, setCategoriesError] = useState('');
  const [banners, setBanners] = useState([]);
  const [bannersError, setBannersError] = useState('');
  const [sections, setSections] = useState([]);
  const [sectionsError, setSectionsError] = useState('');
  const [sectionsLoading, setSectionsLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    fetchCategories();
    fetchBanners();
    fetchSections();
    const params = new URLSearchParams(window.location.search);
    setSearchQuery(params.get('search') || '');
    setSelectedCategory(params.get('category') || 'all');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: '50' });
    const normalizedQuery = deferredSearchQuery.trim();

    if (!normalizedQuery && selectedCategory === 'all') {
      setLoading(false);
      return undefined;
    }

    if (normalizedQuery) params.set('search', normalizedQuery);
    if (selectedCategory !== 'all') params.set('category', selectedCategory);

    const fetchProducts = async () => {
      try {
        setLoading(true);
        setProductsError('');
        const response = await fetch(`/api/public/products?${params}`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error('Unable to load products');
        }

        const result = await response.json();
        if (result.status !== 'success') {
          throw new Error(result.message || 'Unable to load products');
        }

        const transformedProducts = (result.data.products || []).map(product => ({
          ...product,
          imageUrl: getImageUrl(product.primary_image),
          sellingPrice: Number.parseFloat(product.selling_price) || 0,
          price: Number.parseFloat(product.selling_price) || 0,
          stock: product.stock_quantity ?? null
        }));
        setProducts(transformedProducts);
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Fetch products error:', error);
          setProducts([]);
          setProductsError('Unable to load products. Please try again.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    fetchProducts();
    return () => controller.abort();
  }, [deferredSearchQuery, selectedCategory]);

  const fetchBanners = async () => {
    try {
      const response = await fetch('/api/public/banners', { cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to load banners');

      const result = await response.json();
      if (result.status !== 'success') throw new Error(result.message || 'Unable to load banners');
      setBanners(result.data.banners || []);
      setBannersError('');
    } catch (error) {
      console.error('Fetch banners error:', error);
      setBanners([]);
      setBannersError('Promotions are temporarily unavailable.');
    }
  };

  const fetchSections = async () => {
    try {
      const response = await fetch('/api/public/homepage-sections', { cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to load homepage sections');
      const result = await response.json();
      if (result.status !== 'success') throw new Error(result.message || 'Unable to load homepage sections');
      setSections(result.data.sections);
      setSectionsError('');
    } catch (error) {
      console.error('Fetch homepage sections error:', error);
      setSectionsError('Homepage sections are temporarily unavailable.');
    } finally {
      setSectionsLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const response = await fetch('/api/public/categories');
      if (!response.ok) throw new Error('Unable to load categories');
      const result = await response.json();
      if (result.status !== 'success') throw new Error('Unable to load categories');
      setCategoryTree(result.data.categories || []);
      setCategories([{ id: 'all', name: 'All Products' }, ...(result.data.allCategories || [])]);
      setCategoriesError('');
    } catch (error) {
      console.error('Fetch categories error:', error);
      setCategories([{ id: 'all', name: 'All Products' }]);
      setCategoriesError('Categories are temporarily unavailable.');
    }
  };

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedSearchQuery.length > 0;
  const selectedCategoryName = categories.find(category => category.id === selectedCategory)?.name;
  let productSectionTitle = selectedCategory === 'all'
    ? 'Featured Products'
    : selectedCategoryName || 'Products';
  if (isSearching) productSectionTitle = `Search results for "${searchQuery.trim()}"`;

  const filteredProducts = products;
  const isFiltering = isSearching || selectedCategory !== 'all';

  const renderSection = (section) => {
    if (section.type === 'categories') {
      return <div className="-mx-4 lg:-mx-8"><HomepageCategories categories={categoryTree} /></div>;
    }
    if (section.type === 'banners') {
      return (
        <div className="pt-4 lg:pt-8">
          {banners.length > 0 && <HomepageBannerCarousel banners={banners} />}
          {bannersError && <p role="alert" className="text-sm text-red-700">{bannersError}</p>}
        </div>
      );
    }
    if (section.type === 'category_grid') {
      return (
        <section aria-label={section.title}>
          <h2 className="mb-4 text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">{section.title}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {categoryTree.map((category) => (
              <Link key={category.id} href={`/products?${new URLSearchParams({ category: category.id })}`}
                className="flex items-center gap-3 border border-gray-200 bg-white p-3 font-semibold text-gray-900 hover:border-[#5422A6] dark:border-gray-700 dark:bg-gray-800 dark:text-white">
                <span className="flex h-12 w-12 flex-none items-center justify-center overflow-hidden bg-purple-50 text-[#5422A6]">
                  {category.imageUrl ? <img src={category.imageUrl} alt="" className="h-full w-full object-cover" /> : <Package aria-hidden="true" className="h-6 w-6" />}
                </span>
                <span className="text-sm">{category.name}</span>
              </Link>
            ))}
          </div>
        </section>
      );
    }
    if (section.type === 'products') {
      const category = section.categorySlug && categoryTree.find((item) => item.slug === section.categorySlug);
      const viewAllHref = category ? `/products?${new URLSearchParams({ category: category.id })}` : '/products';
      const sectionProducts = section.products.map((product) => ({
        ...product,
        imageUrl: getImageUrl(product.primary_image),
        sellingPrice: Number.parseFloat(product.selling_price) || 0,
        price: Number.parseFloat(product.selling_price) || 0,
        stock: product.stock_quantity ?? null,
      }));
      return (
        <section aria-label={section.title}>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">{section.title}</h2>
            <Link href={viewAllHref} className="inline-flex items-center gap-1 text-sm font-semibold text-[#5422A6] dark:text-purple-300">
              View all <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
          {sectionProducts.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              {sectionProducts.map((product) => <ProductCard key={product.id} product={product} storefront />)}
            </div>
          ) : <p className="text-sm text-gray-600 dark:text-gray-300">No products to show yet.</p>}
        </section>
      );
    }
    if (section.type === 'reseller' || section.type === 'seller') {
      const reseller = section.type === 'reseller';
      const Icon = reseller ? ShoppingBag : Store;
      return (
        <section className="flex flex-col gap-4 bg-[#28104f] p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex items-start gap-4">
            <Icon aria-hidden="true" className="h-9 w-9 flex-none text-[#ffad6e]" />
            <div>
              <h2 className="text-xl font-bold sm:text-2xl">{section.title}</h2>
              <p className="mt-1 text-sm text-purple-100">{reseller ? 'Start your own online business with Skaarvi.' : 'Take your products to more customers.'}</p>
            </div>
          </div>
          <Link href={reseller ? '/register/reseller' : '/manufacturer/register'} className="inline-flex w-fit items-center gap-2 bg-[#ff9148] px-5 py-3 text-sm font-bold text-[#28104f]">
            {reseller ? 'Become a Reseller' : 'Start Selling'} <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </section>
      );
    }
    if (section.type === 'support') {
      return (
        <section className="border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800">
          <div className="flex items-center gap-3">
            <Headphones aria-hidden="true" className="h-8 w-8 flex-none text-[#5422A6] dark:text-purple-300" />
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">{section.title}</h2>
          </div>
          <div className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
            <div><h3 className="font-bold text-gray-900 dark:text-white">Customer support</h3><a href="mailto:support@skaarvi.com" className="mt-1 inline-block text-[#5422A6] dark:text-purple-300">Contact support</a></div>
            <div><h3 className="font-bold text-gray-900 dark:text-white">Order updates</h3><Link href="/customer/orders" className="mt-1 inline-block text-[#5422A6] dark:text-purple-300">Track your orders</Link></div>
            <div><h3 className="font-bold text-gray-900 dark:text-white">Delivery availability</h3><p className="mt-1 text-gray-600 dark:text-gray-300">Check availability at checkout.</p></div>
          </div>
        </section>
      );
    }
    return null;
  };

  return (
    <div className="min-h-screen bg-[#F7F7FA] dark:bg-gray-900 flex flex-col">
      {/* Universal Header with Login Modal */}
      <PublicHeader
        showSearch
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
      />

      <div className="flex-1 flex overflow-x-hidden">
        <main className="flex-1 p-4 lg:p-8 w-full max-w-full">
          {isFiltering ? (
          <>
          {sections.some((section) => section.type === 'categories') && (
            <div className="-mx-4 -mt-4 mb-6 lg:-mx-8 lg:-mt-8"><HomepageCategories categories={categoryTree} /></div>
          )}
          <div className="storefront-reveal flex items-center justify-between mb-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#171717] dark:text-white">
                {productSectionTitle}
              </h2>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                {filteredProducts.length} product{filteredProducts.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>

          {/* Loading State */}
          {loading && (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-12 w-12 animate-spin text-[#5422A6]" />
            </div>
          )}

          {/* Empty State */}
          {!loading && productsError && (
            <p role="alert" className="py-12 text-center text-red-700">{productsError}</p>
          )}
          {!loading && !productsError && filteredProducts.length === 0 && (
            <div className="text-center py-20">
              <Package className="h-16 w-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                No products found
              </h3>
              <p className="text-gray-600 dark:text-gray-400">
                {isSearching ? 'Try a different search term' : 'Products will appear here soon'}
              </p>
            </div>
          )}

          {/* Products Grid */}
          {!loading && filteredProducts.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 w-full">
              {filteredProducts.map((product, index) => (
                <div
                  key={product.id}
                  className="storefront-product"
                  style={{ animationDelay: `${Math.min(index, 5) * 50}ms` }}
                >
                  <ProductCard product={product} storefront />
                </div>
              ))}
            </div>
          )}
          </>
          ) : (
            <>
              {sectionsLoading && <div className="flex justify-center py-20"><Loader2 aria-label="Loading homepage" className="h-10 w-10 animate-spin text-[#5422A6]" /></div>}
              {sectionsError && <p role="alert" className="py-6 text-red-700">{sectionsError}</p>}
              {categoriesError && <p role="alert" className="py-3 text-sm text-red-700">{categoriesError}</p>}
              {sections.map((section, index) => (
                <div key={section.key} className={`mb-10 ${index === 0 && section.type === 'categories' ? '-mt-4 lg:-mt-8' : ''}`}>
                  {renderSection(section)}
                </div>
              ))}
            </>
          )}
        </main>
      </div>

      {/* Footer */}
      <Footer />
    </div>
  );
}
