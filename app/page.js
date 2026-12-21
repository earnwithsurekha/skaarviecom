'use client';

import { useDeferredValue, useEffect, useState } from 'react';
import { Package, Loader2, ArrowRight, Headphones, ShoppingBag, Store, Sparkles } from 'lucide-react';
import Link from 'next/link';
import PublicHeader from '@/components/PublicHeader';
import Footer from '@/components/Footer';
import ProductCard from '@/components/product/ProductCard';
import HomepageBannerCarousel from '@/components/HomepageBannerCarousel';
import HomepageCategories, { getCategoryIcon } from '@/components/HomepageCategories';
import { getHomepageLayout } from '@/lib/homepagePresentation.mjs';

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
  const { navigationSection, bannerSection, contentSections } = getHomepageLayout(sections);

  const renderSection = (section) => {
    if (section.type === 'banners') {
      if (!banners.length && !bannersError) return null;
      return (
        <div className="mb-8">
          {banners.length > 0 && <HomepageBannerCarousel banners={banners} />}
          {bannersError && <p role="alert" className="text-sm text-red-700">{bannersError}</p>}
        </div>
      );
    }
    if (section.type === 'category_grid') {
      if (!categoryTree.length) return null;
      return (
        <section aria-label={section.title}>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="premium-heading text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">{section.title}</h2>
            <Link href="/products" className="shrink-0 text-sm font-semibold text-[#5422A6] hover:underline dark:text-purple-300">View all</Link>
          </div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {categoryTree.slice(0, 6).map((category) => {
              const Icon = getCategoryIcon(category.slug);
              return (
              <Link key={category.id} href={`/products?${new URLSearchParams({ category: category.id })}`}
                className="group flex min-w-0 flex-col items-center gap-2 rounded-xl border border-purple-100 bg-white p-3 text-center font-semibold text-gray-900 shadow-card transition-all hover:border-[#bda3e4] hover:shadow-card-hover motion-safe:hover:-translate-y-1 dark:border-gray-700 dark:bg-gray-800 dark:text-white">
                <span className="flex h-12 w-12 flex-none items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-purple-50 to-orange-50 text-[#5422A6] ring-1 ring-purple-100 transition-transform motion-safe:group-hover:scale-105 dark:from-gray-700 dark:to-gray-700 dark:ring-gray-600">
                  {category.imageUrl ? <img src={category.imageUrl} alt="" className="h-full w-full object-cover" /> : <Icon aria-hidden="true" className="h-6 w-6" />}
                </span>
                <span className="text-xs sm:text-sm">{category.name}</span>
              </Link>
              );
            })}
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
            <h2 className="premium-heading text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">{section.title}</h2>
            <Link href={viewAllHref} className="inline-flex shrink-0 items-center gap-2 rounded-full border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-[#5422A6] transition-colors hover:bg-purple-50 dark:border-gray-600 dark:bg-gray-800 dark:text-purple-300 sm:px-4 sm:text-sm">
              View all <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
            <div tabIndex={0} role="group" aria-label={`${section.title} products, scroll to explore`}
              className="grid grid-flow-col auto-cols-[calc((100%_-_0.75rem)/2)] gap-3 overflow-x-auto pb-3 pt-1 sm:auto-cols-[210px] lg:auto-cols-[calc((100%_-_2.25rem)/4)] xl:auto-cols-[calc((100%_-_3rem)/5)] 2xl:auto-cols-[calc((100%_-_3.75rem)/6)]">
              {sectionProducts.map((product) => <ProductCard key={product.id} product={product} storefront />)}
            </div>
            {sectionProducts.length > 2 && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Scroll or swipe to explore more</p>}
        </section>
      );
    }
    if (section.type === 'partners') {
      return (
        <section aria-label="Grow with Skaarvi">
          <div className="mb-5">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#5422A6] dark:text-purple-300">
              <Sparkles aria-hidden="true" className="h-4 w-4" /> Skaarvi partners
            </p>
            <h2 className="premium-heading text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">Grow with Skaarvi</h2>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">Choose your path. Build your next chapter with us.</p>
          </div>
          <div className={`grid gap-4 ${section.partners.length > 1 ? 'sm:grid-cols-2' : ''}`}>
            {section.partners.map((partner) => {
              const reseller = partner.type === 'reseller';
              const Icon = reseller ? ShoppingBag : Store;
              return (
                <div key={partner.key} className={`homepage-partner-card group flex flex-col rounded-2xl border border-white/15 p-6 text-white sm:p-7 ${reseller ? 'bg-gradient-to-br from-[#241044] via-[#5422A6] to-[#753dc2]' : 'bg-gradient-to-br from-[#29132d] via-[#66234f] to-[#a34336]'}`}>
                  <span aria-hidden="true" className="homepage-partner-glow pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" />
                  <span aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-10 h-48 w-48 rounded-full border border-white/15" />
                  <div className="relative flex items-center justify-between gap-3">
                    <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white">
                      {reseller ? 'Reseller programme' : 'Seller programme'}
                    </span>
                    <span className="rounded-2xl border border-white/20 bg-white/10 p-3 text-orange-200 transition-transform duration-300 motion-safe:group-hover:-rotate-6 motion-safe:group-hover:scale-110">
                      <Icon aria-hidden="true" className="h-7 w-7" />
                    </span>
                  </div>
                  <div className="relative mt-5 flex flex-1 flex-col items-start">
                    <h3 className="text-2xl font-bold tracking-tight">{partner.title}</h3>
                    <p className="mb-5 mt-2 max-w-sm text-sm leading-relaxed text-white/90">{reseller ? 'Start your own online business with Skaarvi.' : 'Showcase your products and connect with more customers on Skaarvi.'}</p>
                    <Link href={reseller ? '/register/reseller' : '/manufacturer/register'}
                      className={`mt-auto inline-flex min-h-11 items-center gap-3 rounded-xl px-5 py-3 text-sm font-bold shadow-lg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white ${reseller ? 'bg-white text-[#5422A6] hover:bg-purple-100' : 'bg-orange-200 text-[#402039] hover:bg-orange-100'}`}>
                      {reseller ? 'Become a Reseller' : 'Start Selling'} <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform duration-200 motion-safe:group-hover:translate-x-1" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      );
    }
    if (section.type === 'support') {
      return (
        <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-card dark:border-gray-700 dark:bg-gray-800">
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
    <div className="storefront-shell flex min-h-screen flex-col bg-[#F7F7FA] dark:bg-gray-900">
      {/* Universal Header with Login Modal */}
      <PublicHeader
        showSearch
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
      />
      {navigationSection && <HomepageCategories categories={categoryTree} />}

      <div className="flex-1 flex overflow-x-hidden">
        <main className="w-full min-w-0 flex-1 p-4 lg:p-6">
          {isFiltering ? (
          <>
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
              {bannerSection && renderSection(bannerSection)}
              {contentSections.filter((section) => section.type !== 'category_grid' || categoryTree.length > 0).map((section) => (
                <div key={section.key} className="mb-8">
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
