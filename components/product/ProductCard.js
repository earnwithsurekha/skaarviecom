'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useDispatch, useSelector } from 'react-redux';
import { Loader2, Package, Star } from 'lucide-react';
import { toast } from 'react-hot-toast';
import ProductSaveButton from './ProductSaveButton';
import ProductShareButton from './ProductShareButton';
import { trackProductClick } from '@/lib/productTracking';
import { getReferralCodeFromStorage } from '@/lib/cartUtils';
import { checkProductForCart } from '@/lib/productCardCart.mjs';
import { addToCart } from '@/store/slices/cartSlice';

export default function ProductCard({
  product,
  source = 'product_listing',
  detailsBasePath,
  onSaveChange,
  storefront = false,
}) {
  const router = useRouter();
  const dispatch = useDispatch();
  const { isAuthenticated, user } = useSelector((state) => state.auth);
  const cartItems = useSelector((state) => state.cart.items);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [adding, setAdding] = useState(false);
  const [stock, setStock] = useState(product.stock);

  useEffect(() => {
    setImageLoaded(false);
    setImageError(false);
  }, [product.imageUrl]);

  useEffect(() => {
    setStock(product.stock);
  }, [product.stock]);

  const stockCount = stock === null || stock === undefined ? null : Number(stock);
  const stockKnown = Number.isInteger(stockCount) && stockCount >= 0;
  const sellingPrice = Number(product.sellingPrice ?? product.price);
  const mrp = product.mrp == null ? null : Number(product.mrp);
  const rating = product.rating == null ? null : Number(product.rating);
  const brand = product.brandName || product.brand_name || product.manufacturer_brand_name || product.manufacturer?.brandName;
  const discount = mrp > 0 && sellingPrice > 0 && mrp > sellingPrice
    ? Math.round(((mrp - sellingPrice) / mrp) * 100)
    : null;

  // Use relative URL for SSR compatibility
  const productUrl = `/products/${product.id}`;

  const handleProductClick = async () => {
    try {
      // Track click (non-blocking)
      trackProductClick(product.id, source).catch(err => 
        console.error('Tracking error:', err)
      );
      
      // Page-specific destinations take precedence for dual-role accounts.
      if (detailsBasePath) {
        router.push(`${detailsBasePath}/${product.id}`);
      } else if (isAuthenticated && user?.role === 'customer') {
        router.push(`/customer/products/${product.id}`);
      } else if (isAuthenticated && (user?.role === 'reseller' || user?.resellerId)) {
        router.push(`/reseller/products/${product.id}`);
      } else {
        // Not logged in or other roles go to public product page
        router.push(`/products/${product.id}`);
      }
    } catch (error) {
      console.error('Navigation error:', error);
    }
  };

  const formatPrice = (price) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(price);
  };

  const handleAddToCart = async () => {
    setAdding(true);
    try {
      const response = await fetch(`/api/public/products/${encodeURIComponent(product.id)}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || result.status !== 'success' || !result.data?.product) {
        throw new Error(result.message || 'Unable to check product availability');
      }

      const current = result.data.product;
      const check = checkProductForCart(current, product.id, cartItems);
      setStock(check.stock);
      if (check.status === 'select_variant') {
        toast('Please select a size or color before adding to cart');
        handleProductClick();
        return;
      }
      if (check.status === 'out_of_stock') {
        toast.error('This product is out of stock');
        return;
      }
      if (check.status === 'limit') {
        toast.error(`Only ${check.stock} available; your cart already has the maximum`);
        return;
      }
      dispatch(addToCart({
        productId: product.id,
        name: current.name,
        price: check.price,
        image: product.imageUrl,
        stock: check.stock,
        quantity: 1,
        referralCode: getReferralCodeFromStorage(),
      }));
      toast.success(`${current.name} added to cart`);
    } catch (error) {
      console.error('Add to cart error:', error);
      toast.error(error.message || 'Unable to add product to cart');
    } finally {
      setAdding(false);
    }
  };

  return (
    <article className="group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-purple-100 bg-white shadow-card transition-[box-shadow,transform,border-color] duration-300 hover:border-purple-300 hover:shadow-card-hover motion-safe:hover:-translate-y-1 dark:border-gray-700 dark:bg-gray-800">
      {/* Product Image */}
      <div 
        className="group relative aspect-square overflow-hidden bg-gradient-to-br from-purple-50 via-gray-50 to-orange-50 dark:from-gray-700 dark:via-gray-700 dark:to-gray-800"
      >
        {product.imageUrl && !imageError ? (
          <>
            <img
              src={product.imageUrl}
              alt={product.name}
              className={`h-full w-full object-contain transition-transform duration-300 group-hover:scale-105 ${
                imageLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              onLoad={() => setImageLoaded(true)}
              onError={() => {
                console.error('Image failed to load:', product.imageUrl);
                setImageError(true);
                setImageLoaded(false);
              }}
            />
            {!imageLoaded && (
              <div className="absolute inset-0 flex items-center justify-center">
                <Package className="h-8 w-8 text-gray-300 dark:text-gray-600 animate-pulse" />
              </div>
            )}
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Package className="h-10 w-10 text-gray-300 dark:text-gray-600" />
          </div>
        )}

        <button
          type="button"
          onClick={handleProductClick}
          className="absolute inset-0 z-[1] cursor-pointer"
          aria-label={`View ${product.name}`}
        />

        {/* Stock Badge */}
        {stockKnown && stockCount <= 10 && stockCount > 0 && (
          <div className={`pointer-events-none absolute left-2 top-2 z-[2] rounded px-2 py-1 text-xs font-bold ${storefront ? 'bg-[#FF9100] text-[#171717]' : 'bg-yellow-500 text-white shadow-md'}`}>
            Only {stockCount} left
          </div>
        )}
        
        {stockKnown && stockCount === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black bg-opacity-50">
            <span className="bg-red-600 text-white px-3 py-1.5 rounded-lg font-bold text-sm shadow-lg">
              Out of Stock
            </span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="absolute top-2 right-2 flex gap-1.5 z-10">
          <ProductSaveButton 
            productId={product.id}
            source={source}
            initialSaved={product.isSaved}
            onSaveChange={(isSaved) => onSaveChange?.(product.id, isSaved)}
          />
          <ProductShareButton
            productId={product.id}
            productName={product.name}
            productImage={product.imageUrl}
            productUrl={productUrl}
            source={source}
          />
        </div>
      </div>

      {/* Product Info */}
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <button
          type="button"
          className={`mb-2 line-clamp-2 min-h-[2.5rem] cursor-pointer text-left text-sm font-semibold leading-5 text-gray-900 transition-colors sm:text-base dark:text-white ${storefront ? 'hover:text-[#5422A6] dark:hover:text-purple-300' : 'hover:text-blue-600 dark:hover:text-blue-400'}`}
          onClick={handleProductClick}
          title={product.name}
        >
          {product.name}
        </button>

        <p className="mb-1 h-5 truncate text-xs text-gray-600 dark:text-gray-300" title={brand || undefined}>
          {brand || '\u00a0'}
        </p>

        {/* Pricing */}
        <div className="flex min-h-[3rem] flex-wrap content-start items-baseline gap-x-1.5 gap-y-1">
          <span className="whitespace-nowrap text-lg font-bold text-gray-900 dark:text-white">
            {Number.isFinite(sellingPrice) && sellingPrice > 0 ? formatPrice(sellingPrice) : 'Price unavailable'}
          </span>
          {Number.isFinite(mrp) && mrp > 0 && (
              <span className={`whitespace-nowrap text-xs text-gray-500 dark:text-gray-400 ${discount ? 'line-through' : ''}`}>
                MRP {formatPrice(mrp)}
              </span>
          )}
          {discount > 0 && (
              <span className="whitespace-nowrap text-xs font-semibold text-green-600 dark:text-green-400">
                {discount}% off
              </span>
          )}
        </div>

        <div className="mb-3 flex min-h-5 flex-wrap items-center gap-x-2 text-xs">
          <span className={stockKnown && stockCount > 0 ? 'text-green-700 dark:text-green-400' : 'text-gray-600 dark:text-gray-300'}>
            {!stockKnown ? 'Stock unavailable' : stockCount > 0 ? 'In stock' : 'Out of stock'}
          </span>
          {Number.isFinite(rating) && rating > 0 && rating <= 5 && (
            <span className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-200">
              <Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              <span aria-label={`${rating} out of 5 stars`}>{rating.toFixed(1)}</span>
            </span>
          )}
        </div>

        {/* CTA Button */}
        <button
          type="button"
          onClick={handleAddToCart}
          disabled={adding || !stockKnown || stockCount === 0}
          className={`mt-auto min-h-11 w-full rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
            !stockKnown || stockCount === 0
              ? 'bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 cursor-not-allowed'
              : storefront ? 'bg-gradient-to-r from-[#5422A6] to-[#7544b5] text-white shadow-sm hover:from-[#431a86] hover:to-[#5422A6]' : 'bg-blue-600 hover:bg-blue-700 text-white'
          }`}
        >
          {adding ? <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="Checking availability" /> :
            !stockKnown ? 'Stock unavailable' : stockCount === 0 ? 'Out of Stock' : 'Add to Cart'}
        </button>
      </div>
    </article>
  );
}
