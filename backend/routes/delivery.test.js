jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('../models', () => ({
  Product: { findAll: jest.fn() },
  Manufacturer: {},
}));

const request = require('supertest');
const express = require('express');
let axios;
let productModel;
let app;
const originalEnv = { ...process.env };

beforeEach(() => {
  jest.resetModules();
  axios = require('axios');
  productModel = require('../models').Product;
  app = express();
  app.use(express.json());
  app.use('/delivery', require('./delivery'));
  process.env.SHIPROCKET_EMAIL = 'test@example.com';
  process.env.SHIPROCKET_PASSWORD = 'test-password';
  productModel.findAll.mockResolvedValue([
    { id: 'p1', name: 'Light product', weight: '0.25', manufacturer: { pincode: '500049' } },
    { id: 'p2', name: 'Heavy product', weight: '2.00', manufacturer: { pincode: '110001' } },
  ]);
});

afterAll(() => { process.env = originalEnv; });

test.each(['cod','cashfree'])('%s checks selected product manufacturers and unit weights', async (paymentMethod) => {
  axios.post.mockResolvedValueOnce({ data: { token: 'test-token' } });
  axios.get.mockImplementation(async (url, options) => ({
    data: { status: 200, data: { available_courier_companies: options.params.pickup_postcode === '500049' ? [{ id: 1 }] : [] } },
  }));
  const response = await request(app).post('/delivery/serviceability').send({
    pin: '500001', paymentMethod,
    items: [{ productId: 'p1', quantity: 3, weight: 99 }, { productId: 'p2', quantity: 1 }],
  });
  expect(response.status).toBe(200);
  expect(productModel.findAll).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: ['p1', 'p2'], status: 'approved' },
  }));
  expect(response.body.data.products).toEqual([
    { productId: 'p1', name: 'Light product', available: true },
    { productId: 'p2', name: 'Heavy product', available: false },
  ]);
  expect(axios.get.mock.calls.map(([, options]) => options.params)).toEqual([
    { pickup_postcode: '500049', delivery_postcode: '500001', weight: 0.5, cod: paymentMethod === 'cod' ? 1 : 0 },
    { pickup_postcode: '110001', delivery_postcode: '500001', weight: 2, cod: paymentMethod === 'cod' ? 1 : 0 },
  ]);
});

test('missing weights and pickup PINs are reported as unknown, not unavailable', async () => {
  productModel.findAll.mockResolvedValue([
    { id: 'p1', name: 'Missing weight', weight: null, manufacturer: { pincode: '500049' } },
    { id: 'p2', name: 'Missing pickup', weight: '1', manufacturer: { pincode: null } },
  ]);
  const response = await request(app).post('/delivery/serviceability').send({
    pin: '500001', paymentMethod: 'cod', items: [{ productId: 'p1', quantity: 1 }, { productId: 'p2', quantity: 1 }],
  });
  expect(response.body.data.products).toEqual([
    expect.objectContaining({ productId: 'p1', available: null, message: expect.stringMatching(/weight/i) }),
    expect.objectContaining({ productId: 'p2', available: null, message: expect.stringMatching(/pickup PIN/i) }),
  ]);
  expect(axios.get).not.toHaveBeenCalled();
});

test('provider failures remain unknown and do not hide other product results', async () => {
  axios.post.mockResolvedValueOnce({ data: { token: 'test-token' } });
  axios.get.mockImplementation(async (url, options) => {
    if (options.params.pickup_postcode === '500049') throw { response: { status: 500 } };
    return { data: { status: 200, data: { available_courier_companies: [{ id: 1 }] } } };
  });
  const response = await request(app).post('/delivery/serviceability').send({
    pin: '500001', paymentMethod: 'razorpay', items: [{ productId: 'p1', quantity: 1 }, { productId: 'p2', quantity: 1 }],
  });
  expect(response.body.data.products).toEqual([
    expect.objectContaining({ productId: 'p1', available: null }),
    expect.objectContaining({ productId: 'p2', available: true }),
  ]);
  expect(axios.get.mock.calls[1][1].params.cod).toBe(0);
});

test('rejects invalid PINs and carts before querying products', async () => {
  const response = await request(app).post('/delivery/serviceability').send({
    pin: '123', paymentMethod: 'cod', items: [{ productId: 'p1', quantity: 1 }],
  });
  expect(response.status).toBe(400);
  expect(productModel.findAll).not.toHaveBeenCalled();
  expect(axios.get).not.toHaveBeenCalled();
});

test('marks a removed product unavailable without hiding other products', async () => {
  productModel.findAll.mockResolvedValue([{ id: 'p1', name: 'Available', weight: '1', manufacturer: { pincode: '500049' } }]);
  axios.post.mockResolvedValueOnce({ data: { token: 'test-token' } });
  axios.get.mockResolvedValueOnce({ data: { status: 200, data: { available_courier_companies: [{ id: 1 }] } } });
  const response = await request(app).post('/delivery/serviceability').send({
    pin: '500001', paymentMethod: 'cod', items: [{ productId: 'p1', quantity: 1 }, { productId: 'removed', quantity: 1 }],
  });
  expect(response.body.data.products).toEqual([
    { productId: 'p1', name: 'Available', available: true },
    { productId: 'removed', name: null, available: false },
  ]);
});

test('refreshes an expired Shiprocket token before retrying', async () => {
  axios.post.mockResolvedValueOnce({ data: { token: 'expired-token' } }).mockResolvedValueOnce({ data: { token: 'new-token' } });
  axios.get.mockImplementation(async (url, options) => {
    if (options.headers.Authorization === 'Bearer expired-token') throw { response: { status: 401 } };
    return { data: { status: 200, data: { available_courier_companies: [{ id: 1 }] } } };
  });

  const response = await request(app).post('/delivery/serviceability').send({
    pin: '500001', paymentMethod: 'cod', items: [{ productId: 'p1', quantity: 1 }],
  });
  expect(response.body.data.products[0].available).toBe(true);
  expect(axios.post).toHaveBeenCalledTimes(2);
});

test('returns a delivery date range only for valid courier estimates', async () => {
  axios.post.mockResolvedValueOnce({ data: { token: 'test-token' } });
  axios.get.mockResolvedValueOnce({ data: { status: 200, data: { available_courier_companies: [
    { etd: '2026-12-10' }, { etd: 'Dec 12, 2026' }, { etd: 'not a date' }, { etd: 'Feb 30, 2026' },
  ] } } });
  const response = await request(app).post('/delivery/serviceability').send({
    pin: '500001', paymentMethod: 'razorpay', items: [{ productId: 'p1', quantity: 1 }],
  });
  expect(response.body.data.products[0]).toMatchObject({
    available: true, estimatedDeliveryFrom: '2026-12-10', estimatedDeliveryTo: '2026-12-12',
  });
});
