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
jest.mock('../models', () => ({
  Product: { findByPk: jest.fn(), create: jest.fn(), findOne: jest.fn() },
  ProductImage: { count: jest.fn() }, ProductVideo: {},
  ProductVariant: { count: jest.fn(), findAll: jest.fn() }, Category: { findByPk: jest.fn() },
  Manufacturer: { findByPk: jest.fn() },
}));
jest.mock('../services/notificationService', () => ({ createNotification: jest.fn() }));
jest.mock('../config/database', () => ({ transaction: jest.fn() }));
const express = require('express');
const request = require('supertest');
const db = require('../config/database');
const { Product, ProductImage, ProductVariant, Category, Manufacturer } = require('../models');
const { sellerProductStatus } = require('../services/sellerProductStatus');
const app = express();
app.use(express.json());
app.use('/products', require('./products'));
app.use('/admin/products', require('./admin/products'));
beforeEach(() => {
  jest.resetAllMocks();
  db.transaction.mockResolvedValue({ rollback: jest.fn(), commit: jest.fn() });
  Product.findByPk.mockResolvedValue({ id: 'p1', manufacturerId: 'm1', status: 'approved' });
  Category.findByPk.mockResolvedValue({ id: 'category1' });
});
test.each(['approved', 'rejected', 'invalid'])('manufacturer cannot create or update status %s', async (status) => {
  const creation = await request(app).post('/products').send({ name: 'Product', categoryId: '11111111-1111-4111-8111-111111111111', costPrice: 10, weight: '1', status });
  const update = await request(app).put('/products/p1').send({ status });
  expect(creation.status).toBe(400);
  expect(update.status).toBe(400);
  expect(Product.create).not.toHaveBeenCalled();
});
test('submitting without images is rejected', async () => {
  const response = await request(app).post('/products').send({ name: 'Product', categoryId: '11111111-1111-4111-8111-111111111111', costPrice: 10, weight: '1', status: 'pending_approval' });
  expect(response.status).toBe(400);
  expect(response.body.message).toContain('image');
});
test('editing an approved listing requires reapproval, while draft and inactive intent is preserved', () => {
  expect(sellerProductStatus(undefined, 'approved')).toBe('pending_approval');
  expect(sellerProductStatus(undefined, 'draft')).toBe('draft');
  expect(sellerProductStatus('inactive', 'approved')).toBe('inactive');
});
test('an approved listing edit is saved as pending approval with existing media retained', async () => {
  const product = { id: 'p1', manufacturerId: 'm1', status: 'approved', update: jest.fn(),
    getCategory: jest.fn().mockResolvedValue({ slug: 'electronics' }) };
  Product.findByPk.mockResolvedValueOnce(product);
  Product.findOne.mockResolvedValueOnce(product);
  ProductVariant.count.mockResolvedValueOnce(0);
  ProductVariant.findAll.mockResolvedValueOnce([]);
  ProductImage.count.mockResolvedValueOnce(1);
  const response = await request(app).put('/products/p1').send({ name: 'Edited name' });
  expect(response.status).toBe(200);
  expect(product.update.mock.calls[0][0]).toEqual({ name: 'Edited name', status: 'pending_approval' });
});
test.each([
  ['pending', 1, 'seller registration'],
  ['approved', 0, 'image'],
])('admin cannot approve an incomplete listing: seller %s, images %s', async (approvalStatus, count, message) => {
  Product.findByPk.mockResolvedValueOnce({ id: 'p1', manufacturerId: 'm1', status: 'pending_approval', update: jest.fn() });
  Manufacturer.findByPk.mockResolvedValueOnce({ approvalStatus });
  ProductImage.count.mockResolvedValueOnce(count);
  const response = await request(app).patch('/admin/products/11111111-1111-4111-8111-111111111111/approve');
  expect(response.status).toBe(409);
  expect(response.body.message).toContain(message);
});
