jest.mock('../middleware/auth', () => ({
  authMiddleware: (req, res, next) => { req.user = { manufacturerId: 'm1' }; next(); },
  manufacturerOnly: (req, res, next) => next(),
  adminOrManufacturer: (req, res, next) => next(),
}));
jest.mock('../middleware/sellerApproval', () => (req, res, next) => next());
jest.mock('../middleware/upload', () => ({
  uploadMiddleware: { productMedia: (req, res, next) => next() },
  validateImageQuality: (req, res, next) => next(),
}));
jest.mock('../models', () => ({
  Product: {}, ProductImage: {}, ProductVideo: {}, ProductVariant: {}, Category: { findByPk: jest.fn() },
}));
jest.mock('../config/database', () => ({ transaction: jest.fn() }));

const express = require('express');
const request = require('supertest');
const database = require('../config/database');
const { Category } = require('../models');
const app = express();
app.use(express.json());
app.use('/products', require('./products'));

test.each([undefined, '', '0', '-1', '0.001', 'abc'])(
  'product creation rejects missing or invalid weight %s before saving',
  async (weight) => {
    const response = await request(app).post('/products').send({
      name: 'Product', categoryId: '0d2fddc7-d286-4f4b-a9e1-186a3e512144',
      costPrice: '10', stockQuantity: '1', weight,
    });
    expect(response.status).toBe(400);
    expect(response.body.errors.some((error) => error.path === 'weight')).toBe(true);
    expect(database.transaction).not.toHaveBeenCalled();
  }
);

test('valid product weight passes creation validation', async () => {
  database.transaction.mockResolvedValueOnce({ rollback: jest.fn() });
  Category.findByPk.mockResolvedValueOnce(null);
  const response = await request(app).post('/products').send({
    name: 'Product', categoryId: '0d2fddc7-d286-4f4b-a9e1-186a3e512144',
    costPrice: '10', stockQuantity: '1', weight: '0.01',
  });
  expect(response.status).toBe(404);
  expect(Category.findByPk).toHaveBeenCalled();
});
