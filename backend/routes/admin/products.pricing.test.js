const express = require('express');
const request = require('supertest');

jest.mock('../../middleware/auth', () => ({
  authMiddleware: (req, res, next) => next(),
  adminOnly: (req, res, next) => next(),
}));
jest.mock('../../models', () => ({
  Product: { findByPk: jest.fn() },
}));

const { Product } = require('../../models');
const app = express();
app.use(express.json());
app.use('/products', require('./products'));
const id = '18a72ae5-716b-4aa3-926f-2df6dfb38801';
let product;

beforeEach(() => {
  product = { costPrice: '100.00', mrp: null, update: jest.fn().mockResolvedValue() };
  Product.findByPk.mockReset().mockResolvedValue(product);
});

test('saves a genuine MRP with numeric selling price', async () => {
  const response = await request(app).put(`/products/${id}/pricing`).send({
    skaarviMargin: 10, resellerMargin: 5, mrp: 150,
  });
  expect(response.status).toBe(200);
  expect(product.update).toHaveBeenCalledWith(expect.objectContaining({ sellingPrice: 120, mrp: 150 }));
});

test('rejects MRP below the selling price, including an existing MRP', async () => {
  product.mrp = '115.00';
  const response = await request(app).put(`/products/${id}/pricing`).send({
    skaarviMargin: 10, resellerMargin: 5,
  });
  expect(response.status).toBe(400);
  expect(product.update).not.toHaveBeenCalled();
});

test('allows an MRP to be cleared and rejects fractional paise', async () => {
  product.mrp = '115.00';
  const cleared = await request(app).put(`/products/${id}/pricing`).send({
    skaarviMargin: 10, resellerMargin: 5, mrp: null,
  });
  expect(cleared.status).toBe(200);
  expect(product.update).toHaveBeenCalledWith(expect.objectContaining({ mrp: null }));
  const invalid = await request(app).put(`/products/${id}/pricing`).send({
    skaarviMargin: 10, resellerMargin: 5, mrp: 150.123,
  });
  expect(invalid.status).toBe(400);
});
