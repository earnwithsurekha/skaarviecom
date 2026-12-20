jest.mock('../middleware/auth', () => ({
  authMiddleware: (req, res, next) => { req.user = { manufacturerId: 'm1' }; next(); },
  manufacturerOnly: (req, res, next) => next(),
  adminOnly: (req, res, next) => next(),
  adminOrManufacturer: (req, res, next) => next(),
}));
jest.mock('../middleware/sellerApproval', () => (req, res, next) => next());
jest.mock('../middleware/upload', () => ({
  uploadMiddleware: { productMedia: (req, res, next) => next() },
  validateImageQuality: (req, res, next) => next(),
}));
jest.mock('../services/notificationService', () => ({}));
jest.mock('../config/database', () => ({}));
jest.mock('../models', () => ({
  Product: { findAndCountAll: jest.fn() },
  ProductImage: {}, ProductVideo: {}, ProductVariant: {}, Category: {},
  Manufacturer: {}, User: {}, Order: {}, StockLog: {}, sequelize: {},
}));

const express = require('express');
const request = require('supertest');
const { Op } = require('sequelize');
const { Product } = require('../models');

const app = express();
app.use('/products', require('./products'));
app.use('/inventory', require('./inventory'));
app.use('/admin/products', require('./admin/products'));

beforeEach(() => {
  Product.findAndCountAll.mockReset();
  Product.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
});

test.each([
  ['/products', ['name', 'sku', 'brandName', 'description'], true],
  ['/inventory', ['name', 'sku', 'brandName', 'description'], true],
  ['/admin/products', ['name', 'sku', 'brandName', 'description'], false],
])('%s searches product fields while preserving its role scope', async (path, fields, manufacturerOnly) => {
  const response = await request(app).get(path).query({ search: 'Cook' });
  expect(response.status).toBe(200);
  const { where } = Product.findAndCountAll.mock.calls[0][0];
  if (manufacturerOnly) expect(where.manufacturerId).toBe('m1');
  expect(where[Op.or]).toEqual(expect.arrayContaining(fields.map((field) => ({
    [field]: { [Op.like]: '%Cook%' },
  }))));
});
