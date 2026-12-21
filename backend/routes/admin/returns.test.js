jest.mock('../../config/database', () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock('../../utils/jwt', () => ({ verifyToken: () => ({ id: 'operator', role: 'admin' }) }));
jest.mock('../../services/adminMfa', () => ({ verifySession: jest.fn() }));
jest.mock('../../services/orderLifecycleNotificationService', () => ({ sendOrderLifecycleNotifications: jest.fn() }));
const express = require('express');
const request = require('supertest');
const db = require('../../config/database');
const app = express();
app.use(express.json());
app.use(require('./returns'));
let transaction;
let variantCount;
beforeEach(() => {
  jest.resetAllMocks();
  variantCount = 1;
  transaction = { commit: jest.fn(), rollback: jest.fn(), finished: false };
  db.transaction.mockResolvedValue(transaction);
  db.query.mockImplementation(async (sql) => {
    if (/SELECT[\s\S]*FROM orders[\s\S]*FOR UPDATE/.test(sql))
      return [{ id: 'order', order_number: 'Fixture order', order_status: 'delivered', commission_paid: false }];
    if (sql.startsWith('SELECT oi.product_id'))
      return [{ product_id: 'product', manufacturer_id: 'seller', quantity: 1, selected_size: 'M', selected_color: 'Blue' }];
    if (sql.startsWith('SELECT stock_quantity FROM products')) return [{ stock_quantity: 9 }];
    if (sql.includes('UPDATE product_variants')) return [null, variantCount];
    if (sql.startsWith('SELECT')) return [];
    return [null, 1];
  });
});
const post = (path, body) => request(app).post(`/order/${path}`).set('Authorization', 'Bearer fixture-token').send(body);
test('approval schedules pickup without restoring stock or declaring the order returned', async () => {
  const response = await post('approve', {});
  expect(response.status).toBe(200);
  expect(db.query.mock.calls.some(([sql]) => sql.includes('UPDATE products') || sql.includes('UPDATE product_variants'))).toBe(false);
  const update = db.query.mock.calls.find(([sql]) => sql.includes('UPDATE orders'));
  expect(update[1].replacements[1]).toBe(false);
  expect(transaction.commit).toHaveBeenCalledTimes(1);
});
test('physical receipt proof is mandatory before inventory changes', async () => {
  expect((await post('receive', {})).status).toBe(400);
  expect(transaction.rollback).toHaveBeenCalledTimes(1);
  expect(db.query.mock.calls.some(([sql]) => sql.includes('UPDATE products'))).toBe(false);
});
test('missing variant rolls back the receipt instead of partially restoring inventory', async () => {
  variantCount = 0;
  const response = await post('receive', { confirmedReceived: true, receiptReference: 'Fixture warehouse receipt' });
  expect(response.status).toBe(409);
  expect(response.body.message).toContain('variant inventory');
  expect(transaction.rollback).toHaveBeenCalledTimes(1);
  expect(transaction.commit).not.toHaveBeenCalled();
});
test('verified complete receipt commits matching product and variant inventory together', async () => {
  expect((await post('receive', { confirmedReceived: true, receiptReference: 'Fixture warehouse receipt' })).status).toBe(200);
  expect(db.query.mock.calls.some(([sql]) => sql.includes('INSERT INTO return_receipts'))).toBe(true);
  expect(db.query.mock.calls.some(([sql]) => sql.includes('UPDATE product_variants'))).toBe(true);
  expect(transaction.commit).toHaveBeenCalledTimes(1);
});
