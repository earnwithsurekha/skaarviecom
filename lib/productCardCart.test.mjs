import test from 'node:test';
import assert from 'node:assert/strict';
import { checkProductForCart } from './productCardCart.mjs';

const product = { id: 'p1', stock_quantity: 3, selling_price: '120.50', hasVariants: false, variants: [] };

test('uses freshly checked stock and selling price and enforces the cart limit', () => {
  assert.deepEqual(checkProductForCart(product, 'p1', []), { status: 'add', stock: 3, price: 120.5 });
  assert.deepEqual(checkProductForCart({ ...product, stock_quantity: 1 }, 'p1', [{ productId: 'p1', quantity: 1 }]), { status: 'limit', stock: 1 });
  assert.deepEqual(checkProductForCart({ ...product, stock_quantity: 0 }, 'p1', []), { status: 'out_of_stock', stock: 0 });
});

test('requires a selection for available variants and respects both stock totals', () => {
  const variantProduct = { ...product, hasVariants: true, variants: [{ stockQuantity: 2 }, { stockQuantity: 0 }] };
  assert.deepEqual(checkProductForCart(variantProduct, 'p1', []), { status: 'select_variant', stock: 2 });
  assert.deepEqual(checkProductForCart({ ...variantProduct, variants: [{ stockQuantity: 0 }] }, 'p1', []), { status: 'out_of_stock', stock: 0 });
  assert.deepEqual(checkProductForCart({ ...variantProduct, stock_quantity: 1 }, 'p1', []), { status: 'select_variant', stock: 1 });
});

test('rejects incomplete availability and invalid prices instead of adding', () => {
  assert.throws(() => checkProductForCart({ ...product, stock_quantity: null }, 'p1', []), /availability/);
  assert.throws(() => checkProductForCart({ ...product, hasVariants: true, variants: [] }, 'p1', []), /variant availability/);
  assert.throws(() => checkProductForCart({ ...product, selling_price: null }, 'p1', []), /selling price/);
});
