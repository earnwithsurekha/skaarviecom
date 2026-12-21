'use client';

import { useDispatch } from 'react-redux';
import { getCartItemId, removeFromCart } from '@/store/slices/cartSlice';

export default function CheckoutDeliveryCheck({ items, delivery, orderLoading }) {
  const dispatch = useDispatch();
  const removeProduct = (productId) => {
    items.filter((item) => item.productId === productId).forEach((item) => {
      dispatch(removeFromCart(getCartItemId(item.productId, item.selectedSize, item.selectedColor)));
    });
  };

  return (
    <div className="rounded-lg bg-white p-4 shadow dark:bg-gray-800 sm:p-6">
      <h2 className="text-xl font-bold text-gray-900 dark:text-white">Delivery availability</h2>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
        Check delivery for the selected products, PIN and payment method.
      </p>
      <button type="button" onClick={delivery.check} disabled={delivery.checking || orderLoading} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50">
        {delivery.checking ? 'Checking...' : 'Check delivery'}
      </button>
      {delivery.error && <p role="alert" className="mt-3 text-sm text-red-700">{delivery.error}</p>}
      {delivery.products && (
        <div role="status" className="mt-3 space-y-2 text-sm">
          {delivery.confirmed ? (
            <p className="text-green-700">Delivery is available for all selected products.</p>
          ) : delivery.products.filter((product) => product.available !== true).map((product) => (
            <div key={product.productId} className="flex items-center justify-between gap-3 text-red-700">
              <span>{product.available === false ? `Delivery unavailable for ${product.name || items.find((item) => item.productId === product.productId)?.name || 'this product'}.` : `Could not check ${product.name}: ${product.message || 'Please try again.'}`}</span>
              <button type="button" onClick={() => removeProduct(product.productId)} className="font-semibold underline">Remove</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
