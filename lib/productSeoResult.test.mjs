import test from 'node:test';
import assert from 'node:assert/strict';
import { getProductSeoResult } from './productSeoResult.mjs';

test('preserves product metadata and distinguishes missing products', async () => {
  const data = { title: 'Product', structuredData: { name: 'Product' } };
  assert.deepEqual(await getProductSeoResult(async () => ({ status: 200, ok: true, json: async () => ({ data }) })),
    { status: 'available', data });
  assert.deepEqual(await getProductSeoResult(async () => ({ status: 404, ok: false })), { status: 'not_found' });
});

test('reports temporary service and network failures without treating them as missing products', async () => {
  const original = console.error;
  const messages = [];
  console.error = (...args) => messages.push(args);
  try {
    assert.deepEqual(await getProductSeoResult(async () => ({ status: 503, ok: false })), { status: 'unavailable' });
    assert.deepEqual(await getProductSeoResult(async () => { throw new TypeError('fetch failed'); }), { status: 'unavailable' });
    assert.equal(messages.length, 2);
  } finally {
    console.error = original;
  }
});

test('surfaces unexpected HTTP errors and malformed successful responses', async () => {
  await assert.rejects(getProductSeoResult(async () => ({ status: 403, ok: false })), /403/);
  await assert.rejects(getProductSeoResult(async () => ({ status: 200, ok: true, json: async () => ({}) })), /Invalid/);
  await assert.rejects(getProductSeoResult(async () => { throw new Error('unexpected'); }), /unexpected/);
});
