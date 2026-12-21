import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCheckoutSummary } from './checkoutSummary.mjs';

test('itemizes the cart fee and coupon before a verified quote', () => {
  const cart = { subtotal: 599, shipping: 0, platformFee: 5, total: 604 };
  assert.deepEqual(getCheckoutSummary(cart, null, null), {
    ...cart, discount: 0, additionalTax: 0,
  });
  assert.deepEqual(getCheckoutSummary(cart, { discount: 50, total: 554 }, null), {
    ...cart, discount: 50, additionalTax: 0, total: 554,
  });
  assert.deepEqual(getCheckoutSummary(cart, {
    subtotal: 500, shipping: 50, platformFee: 10, discount: 20, total: 540,
  }, null), {
    subtotal: 500, shipping: 50, platformFee: 10, discount: 20, additionalTax: 0, total: 540,
  });
});

test('uses verified amounts and itemizes only additional GST', () => {
  const cart = { subtotal: 599, shipping: 0, platformFee: 5, total: 604 };
  const quote = { subtotal: 500, shipping: 50, platformFee: 10, discount: 20, total: 567, gstEnabled: true };
  assert.deepEqual(getCheckoutSummary(cart, { discount: 50 }, quote), {
    subtotal: 500, shipping: 50, platformFee: 10, discount: 20, additionalTax: 27, total: 567,
  });
  assert.equal(getCheckoutSummary(cart, null, { ...quote, total: 540 }).additionalTax, 0);
  assert.equal(getCheckoutSummary(cart, null, {
    subtotal: 100.15, shipping: 50, platformFee: 5, discount: 10.1, total: 152.08, gstEnabled: true,
  }).additionalTax, 7.03);
});
