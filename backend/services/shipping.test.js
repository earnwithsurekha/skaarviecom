jest.mock('../config/database', () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock('./deliveryService', () => ({ shiprocketRequest: jest.fn() }));
jest.mock('./orderLifecycleNotificationService', () => ({ sendOrderLifecycleNotifications: jest.fn() }));
jest.mock('./cashfreePayments', () => ({ changeStatus: jest.fn() }));
const db = require('../config/database');
const delivery = require('./deliveryService');
const shipping = require('./shipping');
const order = { id: 'order', payment_method: 'cod', order_status: 'processing', total_amount: 105, final_amount: 155, shipping_fee: 50, discount_amount: 0,
  shipping_address: { fullName: 'Test buyer', address: 'Test address', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', mobile: '9999999999' } };
const item = { manufacturer_id: 'seller', product_id: 'product', product_name: 'Test item', quantity: 1, selling_price: 100, item_total: 100, weight: 0.5 };
const parcel = { length: 10, breadth: 10, height: 10, weight: 1, courierId: 1 };
beforeEach(() => {
  jest.resetAllMocks();
  process.env.SHIPROCKET_SHIPPING_ENABLED = 'true'; process.env.SHIPROCKET_EMAIL = 'test@example.test'; process.env.SHIPROCKET_PASSWORD = 'test-only';
  process.env.SHIPROCKET_PICKUPS_JSON = JSON.stringify({ seller: { name: 'Registered pickup', pincode: '560001' } });
  db.transaction.mockImplementation((fn) => fn({}));
});
test('unpaid Cashfree orders never create shipment intents', async () => {
  db.query.mockResolvedValue([{ ...order, payment_method: 'cashfree', payment_status: 'pending' }]);
  await expect(shipping.create('order', 'seller', 'forward', parcel, 'actor')).rejects.toThrow('Verified payment');
  expect(delivery.shiprocketRequest).not.toHaveBeenCalled();
});
test('multi-seller COD cannot invent collection allocations', async () => {
  db.query.mockResolvedValueOnce([order]).mockResolvedValueOnce([item, { ...item, manufacturer_id: 'another' }]);
  await expect(shipping.create('order', 'seller', 'forward', parcel, 'actor')).rejects.toThrow('management approval');
  expect(delivery.shiprocketRequest).not.toHaveBeenCalled();
});
test('carrier quote stays separate while COD payable preserves recorded customer charges', async () => {
  db.query.mockResolvedValueOnce([order]).mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockResolvedValue([]);
  delivery.shiprocketRequest.mockResolvedValueOnce({ data: { available_courier_companies: [{ courier_company_id: 1, rate: 80 }] } })
    .mockResolvedValueOnce({ order_id: 100, shipment_id: 200 });
  await shipping.create('order', 'seller', 'forward', parcel, 'actor');
  expect(delivery.shiprocketRequest.mock.calls[1][2]).toMatchObject({ sub_total: 100, shipping_charges: 50, transaction_charges: 5, total_discount: 0, payment_method: 'COD' });
  expect(db.query.mock.calls.find(([sql]) => sql.includes('SET quoted_cost'))[1].replacements[0]).toBe(80);
});
test('reverse quotes explicitly request return serviceability with the recorded parcel value', async () => {
  process.env.SHIPROCKET_PICKUPS_JSON = JSON.stringify({ seller: { name: 'Registered pickup', pincode: '560002',
    contactName: 'Warehouse', address: 'Warehouse road', city: 'Bengaluru', state: 'Karnataka', phone: '9999999999' } });
  db.query.mockResolvedValueOnce([{ ...order, order_status: 'delivered', return_status: 'approved' }])
    .mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockResolvedValue([]);
  delivery.shiprocketRequest.mockResolvedValueOnce({ data: { available_courier_companies: [{ courier_company_id: 1, rate: 80 }] } })
    .mockResolvedValueOnce({ order_id: 100, shipment_id: 200 });
  await shipping.create('order', 'seller', 'return', parcel, 'actor');
  expect(delivery.shiprocketRequest.mock.calls[0][2]).toMatchObject({ is_return: 1, declared_value: 100,
    pickup_postcode: '560001', delivery_postcode: '560002', cod: 0, length: 10, breadth: 10, height: 10 });
  expect(delivery.shiprocketRequest.mock.calls[1][1]).toBe('/orders/create/return');
});
test('unconfirmed creation keeps its intent and never marks it safely retryable', async () => {
  db.query.mockResolvedValueOnce([order]).mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockResolvedValue([]);
  delivery.shiprocketRequest.mockResolvedValueOnce({ data: { available_courier_companies: [{ courier_company_id: 1, rate: 80 }] } })
    .mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
  await expect(shipping.create('order', 'seller', 'forward', parcel, 'actor')).rejects.toThrow('duplicate');
  expect(db.query.mock.calls.some(([sql]) => sql.includes("SET status='not_created'"))).toBe(false);
});
test('carrier identity mismatch cannot mark an order delivered', async () => {
  db.query.mockResolvedValue([{ id: 'shipment', shipment_id: 200, status: 'INTRANSIT' }]);
  delivery.shiprocketRequest.mockResolvedValue({ tracking_data: { shipment_track: [{ shipment_id: 999, current_status: 'DELIVERED' }] } });
  await expect(shipping.refresh('shipment')).rejects.toThrow('identity');
  expect(db.query).toHaveBeenCalledTimes(1);
});
test('terminal delivery cannot regress on delayed tracking updates', async () => {
  db.query.mockResolvedValue([{ id: 'shipment', shipment_id: 200, status: 'DELIVERED' }]);
  delivery.shiprocketRequest.mockResolvedValue({ tracking_data: { shipment_track: [{ shipment_id: 200, current_status: 'IN TRANSIT' }] } });
  await expect(shipping.refresh('shipment')).rejects.toThrow('regression');
});
test('registered reverse shipments require every seller package to be delivered before receipt', async () => {
  db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'return-package' }]).mockResolvedValueOnce([{ count: 1 }]);
  await expect(shipping.validateReceipt('order', { confirmedReceived: true, receiptReference: 'Warehouse receipt 1' }, {})).rejects.toThrow('All return packages');
});
test('unknown pickup outcomes cannot be submitted again', async () => {
  db.query.mockResolvedValueOnce([{ id: 'shipment', shipment_id: 200, awb: 'awb', kind: 'forward', order_id: 'order' }])
    .mockResolvedValueOnce([order]).mockResolvedValueOnce([null, 0]);
  await expect(shipping.dispatch('shipment')).rejects.toThrow('already requested');
  expect(delivery.shiprocketRequest).not.toHaveBeenCalled();
});
test('unknown cancellation is verified without another provider cancellation request', async () => {
  db.query.mockResolvedValueOnce([{ id: 'shipment', provider_order_id: 100, status: 'CANCELLATIONUNKNOWN', merchant_reference: 'reference' }])
    .mockResolvedValueOnce([{ status: 'CANCELLATIONUNKNOWN' }]).mockResolvedValueOnce([]);
  delivery.shiprocketRequest.mockResolvedValue({ data: { channel_order_id: 'reference', status: 'CANCELLED' } });
  await shipping.cancel('shipment');
  expect(delivery.shiprocketRequest).toHaveBeenCalledTimes(1);
  expect(delivery.shiprocketRequest.mock.calls[0][0]).toBe('GET');
});
test('pending provider actions block cancellation before any external side effect', async () => {
  db.query.mockResolvedValue([{ id: 'shipment', provider_order_id: 100, awb_state: 'unknown' }]);
  await expect(shipping.cancel('shipment')).rejects.toThrow('pending AWB');
  expect(delivery.shiprocketRequest).not.toHaveBeenCalled();
});
test('cancelled shipments cannot request another pickup', async () => {
  db.query.mockResolvedValue([{ id: 'shipment', shipment_id: 200, status: 'CANCELLED' }]);
  await expect(shipping.dispatch('shipment')).rejects.toThrow('no longer eligible');
  expect(delivery.shiprocketRequest).not.toHaveBeenCalled();
});
test('concurrent binding cannot report success after the saved intent changes', async () => {
  db.query.mockResolvedValueOnce([{ merchant_reference: 'reference' }]).mockResolvedValueOnce([null, 0]);
  delivery.shiprocketRequest.mockResolvedValue({ data: { channel_order_id: 'reference', shipments: { id: 200 } } });
  await expect(shipping.bind('shipment', 100)).rejects.toThrow('changed during binding');
});
test('shipping CSV exports include records beyond the interactive list limit', async () => {
  const express = require('express');
  const request = require('supertest');
  const app = express();
  app.use(require('../routes/shipping').adminRouter);
  db.query.mockResolvedValue(Array.from({ length: 501 }, (_, index) => ({ id: `shipment-${index}`, awb: '=unsafe-formula' })));
  const response = await request(app).get('/?export=csv');
  expect(response.status).toBe(200);
  expect(response.text).toContain('shipment-500');
  expect(response.text).toContain("'=unsafe-formula");
});
test('oversized shipping exports fail explicitly instead of silently truncating', async () => {
  const express = require('express');
  const request = require('supertest');
  const app = express();
  app.use(require('../routes/shipping').adminRouter);
  db.query.mockResolvedValue(Array(50001).fill({ id: 'shipment' }));
  const response = await request(app).get('/?export=csv');
  expect(response.status).toBe(413);
  expect(response.body.message).toContain('exceeds');
});
