import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getProductSuggestions, matchesProductSearch } from './productSearch.mjs';

test('matches product names and available catalog details case-insensitively', () => {
  const product = { name: 'Cooker', sku: 'SKU-42', description: 'Electric', brand_name: 'Example', category: { name: 'Kitchen' } };
  for (const term of ['COOK', 'sku-42', 'electric', 'example', 'kitchen']) {
    assert.equal(matchesProductSearch(product, term), true);
  }
  assert.equal(matchesProductSearch(product, 'laptop'), false);
  assert.equal(matchesProductSearch(product, ' '), false);
  assert.equal(matchesProductSearch({ productName: 'Mixer', productSku: 'M-1' }, 'm-1'), true);
});

test('suggestions contain unique matching product names and are limited', () => {
  const products = [
    { id: 1, name: 'Rice Cooker' },
    { id: 2, name: 'Rice Cooker' },
    ...Array.from({ length: 8 }, (_, index) => ({ id: index + 3, name: `Rice ${index}` })),
    { id: 20, name: 'Mixer' },
  ];
  assert.deepEqual(getProductSuggestions(products, 'RICE').map((product) => product.name),
    ['Rice Cooker', 'Rice 0', 'Rice 1', 'Rice 2', 'Rice 3', 'Rice 4']);
  assert.deepEqual(getProductSuggestions(products, ''), []);
});
