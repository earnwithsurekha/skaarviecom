const express = require('express');
const request = require('supertest');

jest.mock('../models', () => ({ sequelize: { query: jest.fn() } }));
jest.mock('../middleware/auth', () => ({
  authMiddleware: (req, res, next) => {
    if (!req.headers.authorization) return res.status(401).json({ status: 'error' });
    req.user = { id: 'user-1', role: req.headers.authorization === 'admin' ? 'admin' : 'customer' };
    next();
  },
  adminOnly: (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ status: 'error' }),
}));

const { sequelize } = require('../models');
const { publicRouter, adminRouter } = require('./productReviews');
const app = express();
app.use(express.json());
app.use('/reviews', publicRouter);
app.use('/admin/reviews', adminRouter);
const id = '18a72ae5-716b-4aa3-926f-2df6dfb38801';
beforeEach(() => sequelize.query.mockReset());

test('only returns approved reviews and their approved average', async () => {
  sequelize.query.mockResolvedValueOnce([{ count: 1, average: '4.0000' }])
    .mockResolvedValueOnce([{ rating: 4, comment: 'Good', created_at: '2026-01-01' }]);
  const response = await request(app).get(`/reviews/${id}`);
  expect(response.body.data).toMatchObject({ count: 1, average: 4, reviews: [{ rating: 4, comment: 'Good' }] });
  expect(sequelize.query.mock.calls[0][0]).toContain("status = 'approved'");
  expect(sequelize.query.mock.calls[1][0]).toContain("status = 'approved'");
  expect(sequelize.query.mock.calls[1][0]).not.toContain('user_id');
});

test('requires a delivered purchase and keeps submitted reviews pending', async () => {
  sequelize.query.mockResolvedValueOnce([]);
  const denied = await request(app).post(`/reviews/${id}`).set('Authorization', 'customer').send({ rating: 5, comment: 'Good' });
  expect(denied.status).toBe(403);
  expect(sequelize.query.mock.calls[0][0]).toContain("o.order_status = 'delivered'");
  sequelize.query.mockReset().mockResolvedValueOnce([{ id }]).mockResolvedValueOnce([]);
  const submitted = await request(app).post(`/reviews/${id}`).set('Authorization', 'customer').send({ rating: 5, comment: ' Good ' });
  expect(submitted.status).toBe(201);
  expect(sequelize.query.mock.calls[1][0]).toContain("'pending'");
  expect(sequelize.query.mock.calls[1][1].replacements.comment).toBe('Good');
});

test('rejects invalid submissions and prevents duplicate reviews', async () => {
  const invalid = await request(app).post(`/reviews/${id}`).set('Authorization', 'customer').send({ rating: 6, comment: 'Good' });
  expect(invalid.status).toBe(400);
  sequelize.query.mockResolvedValueOnce([{ id }]).mockRejectedValueOnce({ name: 'SequelizeUniqueConstraintError' });
  const duplicate = await request(app).post(`/reviews/${id}`).set('Authorization', 'customer').send({ rating: 5, comment: 'Good' });
  expect(duplicate.status).toBe(409);
});

test('restricts moderation to administrators', async () => {
  const forbidden = await request(app).patch(`/admin/reviews/${id}`).set('Authorization', 'customer').send({ status: 'approved' });
  expect(forbidden.status).toBe(403);
  sequelize.query.mockResolvedValueOnce([undefined, 1]);
  const approved = await request(app).patch(`/admin/reviews/${id}`).set('Authorization', 'admin').send({ status: 'approved' });
  expect(approved.status).toBe(200);
  expect(sequelize.query.mock.calls[0][1].replacements.status).toBe('approved');
});
