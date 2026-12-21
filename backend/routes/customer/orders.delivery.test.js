jest.mock('../../config/database', () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock('../../utils/jwt', () => ({ verifyToken: jest.fn(() => ({ id: 'user-1' })) }));
jest.mock('../../services/deliveryService', () => {
  class DeliveryError extends Error {
    constructor(message, statusCode = 503) { super(message); this.statusCode = statusCode; }
  }
  return { checkDelivery: jest.fn(), DeliveryError };
});
jest.mock('../../services/commissionService', () => ({ calculateCommission: jest.fn(), creditPendingCommission: jest.fn(), cancelCommission: jest.fn() }));
jest.mock('../../services/orderLifecycleNotificationService', () => ({ sendOrderLifecycleNotifications: jest.fn() }));
jest.mock('jsonwebtoken', () => ({ verify: jest.fn(() => ({ id: 'user-1' })) }));

const express = require('express');
const request = require('supertest');
const database = require('../../config/database');
const { checkDelivery } = require('../../services/deliveryService');
const app = express();
app.use(express.json());
app.use('/customer', require('./orders'));

beforeEach(() => {
  jest.clearAllMocks();
  database.query.mockResolvedValue([{ id: 'customer-1' }]);
});

test('coupon validation returns the server-calculated fee and shipping breakdown', async () => {
  database.query.mockImplementation(async (sql) => {
    if (sql.includes('FROM products p')) return [{ id: 'p1', selling_price: '250.00' }];
    if (sql.includes('FROM admin_coupons')) return [{ code: 'SAVE', discount_type: 'fixed', discount_value: 20, minimum_spend: 0 }];
    return [];
  });
  const response = await request(app).post('/customer/coupons/validate')
    .set('Authorization', 'Bearer test').send({ code: 'SAVE', items: [{ productId: 'p1', quantity: 2 }] });
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ subtotal: 500, shipping: 50, platformFee: 10, discount: 20, total: 540 });
});

test.each([
  [false, 409],
  [null, 503],
])('does not create an order when delivery status is %s', async (available, status) => {
  checkDelivery.mockResolvedValue([{ productId: 'p1', name: 'Product', available }]);
  const response = await request(app).post('/customer/orders').set('Authorization', 'Bearer test').send({
    items: [{ productId: 'p1', quantity: 1 }],
    shippingAddress: { fullName: 'Test', mobile: '1234567890', email: 'test@example.com', pincode: '500001' },
    paymentMethod: 'cod',
  });
  expect(response.status).toBe(status);
  expect(database.transaction).not.toHaveBeenCalled();
});

test('continues order processing when selected products are deliverable', async () => {
  checkDelivery.mockResolvedValue([{ productId: 'p1', name: 'Product', available: true }]);
  database.transaction.mockRejectedValueOnce(new Error('test transaction failure'));
  const response = await request(app).post('/customer/orders').set('Authorization', 'Bearer test').send({
    items: [{ productId: 'p1', quantity: 1 }],
    shippingAddress: { fullName: 'Test', mobile: '1234567890', email: 'test@example.com', pincode: '500001' },
    paymentMethod: 'cod',
  });
  expect(database.transaction).toHaveBeenCalledTimes(1);
  expect(response.status).toBe(500);
});

test.each(['cod','cashfree'])('%s platform-funded coupons preserve item earnings and ignore client-supplied totals', async (paymentMethod) => {
  const previous={...process.env};
  if (paymentMethod === 'cashfree') Object.assign(process.env,{CASHFREE_ENABLED:'true',CASHFREE_ENVIRONMENT:'sandbox',
    CASHFREE_CLIENT_ID:'test',CASHFREE_CLIENT_SECRET:'test',CASHFREE_RETURN_ORIGIN:'http://localhost:3000',
    CASHFREE_WEBHOOK_URL:'http://localhost:5000/api/payments/cashfree/webhook'});
  database.query.mockReset();
  database.transaction.mockReset();
  const transaction = { commit: jest.fn(), rollback: jest.fn() };
  database.transaction.mockResolvedValue(transaction);
  const product = { id: 'p1', name: 'Product', selling_price: '100.00', reseller_margin: '10.00', skaarvi_margin: '5.00', cost_price: '85.00', stock_quantity: 10, manufacturer_id: 'seller1' };
  database.query.mockImplementation(async (sql) => {
    if (sql.includes('FROM customers')) return [{ id: 'customer1' }];
    if (sql.includes('FROM admin_coupons')) return [{ code: 'SAVE', discount_type: 'fixed', discount_value: 50, minimum_spend: 0 }];
    if (sql.includes('FROM resellers')) return [{ id: 'reseller1' }];
    if (sql.includes('FROM products p')) return [product];
    if (sql.includes('SELECT id FROM orders')) return [{ id: 'order1' }];
    return [];
  });
  const commissions = require('../../services/commissionService');
  commissions.calculateCommission.mockResolvedValue({ totalCommission: 20 });
  require('../../services/orderLifecycleNotificationService').sendOrderLifecycleNotifications.mockResolvedValue(undefined);
  checkDelivery.mockResolvedValue([{ productId: 'p1', available: true }]);
  const response = await request(app).post('/customer/orders').set('Authorization','Bearer test').send({
    items: [{ productId: 'p1', quantity: 2, price: 0.01 }], totalAmount: 1, couponCode: 'save', referralCode: 'OWN',
    shippingAddress: { fullName: 'Customer', mobile: '1234567890', email: 'customer@example.test', pincode: '500001' }, paymentMethod,
    ...(paymentMethod === 'cashfree' && {checkoutKey:'00000000-0000-4000-8000-000000000001'}),
  });
  expect(response.status).toBe(201);
  expect(response.body.data).toMatchObject({ totalAmount: 260, finalAmount: 210, discountAmount: 50 });
  const order = database.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO orders'));
  expect(order[1].replacements.slice(3,8)).toEqual([260,210,50,50,'SAVE']);
  const item = database.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO order_items'));
  expect(item[1].replacements.slice(12,17)).toEqual([200,30,170,20,10]);
  if (paymentMethod === 'cod') expect(commissions.creditPendingCommission).toHaveBeenCalledWith('order1', expect.any(String), 'reseller1', 20, database, transaction);
  else {
    expect(commissions.creditPendingCommission).not.toHaveBeenCalled();
    expect(database.query.mock.calls.some(([sql]) => sql.includes('total_orders = total_orders + 1'))).toBe(false);
  }
  expect(transaction.commit).toHaveBeenCalled();
  process.env=previous;
});

test('Cashfree without credentials cannot reserve inventory or create an order',async () => {
  const enabled=process.env.CASHFREE_ENABLED;
  process.env.CASHFREE_ENABLED='false';
  const response=await request(app).post('/customer/orders').set('Authorization','Bearer test').send({
    items:[{productId:'p1',quantity:1}],paymentMethod:'cashfree',checkoutKey:'00000000-0000-4000-8000-000000000001',
    shippingAddress:{fullName:'Test',mobile:'9876543210',email:'customer@example.test',pincode:'500001'},
  });
  expect(response.status).toBe(503);expect(database.transaction).not.toHaveBeenCalled();
  if (enabled === undefined) delete process.env.CASHFREE_ENABLED;else process.env.CASHFREE_ENABLED=enabled;
});

test.each(['razorpay','upi','wallet'])('new checkout rejects the unimplemented %s flow',async (paymentMethod) => {
  const response=await request(app).post('/customer/orders').set('Authorization','Bearer test').send({
    items:[{productId:'p1',quantity:1}],paymentMethod,
    shippingAddress:{fullName:'Test',mobile:'9876543210',email:'customer@example.test',pincode:'500001'},
  });
  expect(response.status).toBe(400);
  expect(database.transaction).not.toHaveBeenCalled();
});

test('order details expose delivery, refund and replacement history only after ownership is verified', async () => {
    database.query.mockReset();
    database.query
      .mockResolvedValueOnce([{ id: 'customer-1' }])
      .mockResolvedValueOnce([{ id: 'order-1', shipping_address: '{}', delivered_at: '2026-12-20', refund_status: 'pending' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ status: 'delivered', notes: 'Delivered', created_at: '2026-12-20' }])
      .mockResolvedValueOnce([{ status: 'approved' }]);
    const response = await request(app).get('/customer/orders/order-1').set('Authorization', 'Bearer test');
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ order: { refund_status: 'pending' }, history: [{ status: 'delivered' }], replacement: { status: 'approved' } });
    expect(database.query.mock.calls[1][0]).toContain('WHERE o.id = ? AND o.customer_id = ?');
    expect(database.query.mock.calls[1][0]).toContain('o.tracking_number');
  });

  test('does not expose history or items for an order belonging to another customer', async () => {
    database.query.mockReset();
    database.query.mockResolvedValueOnce([{ id: 'customer-1' }]).mockResolvedValueOnce([]);
    const response = await request(app).get('/customer/orders/order-1').set('Authorization', 'Bearer test');
    expect(response.status).toBe(404);
    expect(database.query).toHaveBeenCalledTimes(2);
  });

  test('blocks return requests while a replacement is pending', async () => {
    database.query.mockReset();
    const transaction = { rollback: jest.fn(), commit: jest.fn() };
    database.transaction.mockResolvedValueOnce(transaction);
    database.query
      .mockResolvedValueOnce([{ id: 'customer-1' }])
      .mockResolvedValueOnce([{ id: 'order-1', order_status: 'delivered', return_status: null }])
      .mockResolvedValueOnce([{ id: 'replacement-1' }]);
    const response = await request(app).post('/customer/orders/order-1/return').set('Authorization', 'Bearer test').send({ reason: 'Damaged', description: 'The product arrived damaged and cannot be used.' });
    expect(response.status).toBe(409);
    expect(transaction.rollback).toHaveBeenCalled();
    expect(database.query.mock.calls[1][0]).toContain('FOR UPDATE');
    expect(database.query).toHaveBeenCalledTimes(3);
  });
