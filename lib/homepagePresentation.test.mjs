import test from 'node:test';
import assert from 'node:assert/strict';
import { getHomepageLayout } from './homepagePresentation.mjs';

const collection = (key, ids, selectionMode = 'automatic') => ({
  key, type: 'products', selectionMode, products: ids.map((id) => ({ id })),
});

test('removes empty and repeated automatic collections without mutating input', () => {
  const sections = [
    collection('empty', []),
    collection('new', ['a', 'b']),
    collection('best', ['b', 'c']),
    collection('fashion', ['a', 'b']),
  ];
  const original = structuredClone(sections);
  const { contentSections } = getHomepageLayout(sections);
  assert.deepEqual(contentSections.map((section) => [section.key, section.products.map((product) => product.id)]),
    [['new', ['a', 'b']], ['best', ['c']]]);
  assert.deepEqual(sections, original);
});

test('caps automatic previews but preserves explicit admin assignments and their order', () => {
  const ids = Array.from({ length: 8 }, (_, index) => String(index));
  const { contentSections } = getHomepageLayout([
    collection('automatic', ids),
    collection('assigned', [...ids].reverse(), 'assigned'),
  ]);
  assert.deepEqual(contentSections[0].products.map((product) => product.id), ids.slice(0, 6));
  assert.deepEqual(contentSections[1].products.map((product) => product.id), [...ids].reverse());
});

test('places categories after the first collection and combines only enabled partner sections', () => {
  const categories = { key: 'categories', type: 'category_grid' };
  const seller = { key: 'seller', type: 'seller', title: 'Sell here' };
  const support = { key: 'support', type: 'support' };
  const { contentSections } = getHomepageLayout([
    support, seller, categories, collection('first', ['a']), collection('second', ['b']),
  ]);
  assert.deepEqual(contentSections.map((section) => section.key), ['first', 'categories', 'second', 'partners', 'support']);
  assert.deepEqual(contentSections[3].partners, [seller]);
  assert.deepEqual(getHomepageLayout([categories]).contentSections, [categories]);
  assert.deepEqual(getHomepageLayout([]).contentSections, []);
});

