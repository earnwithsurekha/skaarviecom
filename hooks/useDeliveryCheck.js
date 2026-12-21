'use client';

import { useEffect, useRef, useState } from 'react';

export default function useDeliveryCheck(items, pin, paymentMethod) {
  const [deliveryResult, setDeliveryResult] = useState(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const controllerRef = useRef(null);
  const key = JSON.stringify({
    pin,
    paymentMethod,
    items: items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
  });
  const products = deliveryResult?.key === key ? deliveryResult.products : null;

  useEffect(() => {
    setDeliveryResult(null);
    setError('');
    setChecking(false);
    return () => controllerRef.current?.abort();
  }, [key]);

  const check = async () => {
    if (!/^[1-9]\d{5}$/.test(pin)) {
      setError('Enter a valid six-digit delivery PIN.');
      return;
    }
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    setDeliveryResult(null);
    setError('');
    setChecking(true);
    try {
      const response = await fetch('/api/public/delivery/serviceability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: key,
        signal: controller.signal,
      });
      const data = await response.json();
      const result = data.data?.products;
      const ids = new Set(items.map((item) => item.productId));
      if (!response.ok || data.status !== 'success') {
        throw new Error(data.message || 'Delivery availability could not be checked.');
      }
      if (!Array.isArray(result) || result.length !== ids.size ||
          new Set(result.map((product) => product.productId)).size !== ids.size ||
          result.some((product) => !ids.has(product.productId) ||
            ![true, false, null].includes(product.available))) {
        throw new Error('Delivery availability could not be checked. Please try again.');
      }
      setDeliveryResult({ key, products: result });
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || 'Delivery availability could not be checked.');
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  };

  return { products, error, checking, check, confirmed: Boolean(products?.length) && products.every((product) => product.available === true) };
}
