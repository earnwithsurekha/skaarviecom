const express = require('express');
const request = require('supertest');

jest.mock('../../middleware/auth', () => ({
  authMiddleware: (req, res, next) => next(),
  adminOnly: (req, res, next) => next(),
}));
jest.mock('../../models', () => ({ sequelize: { query: jest.fn() } }));

const { sequelize } = require('../../models');
const app = express();
app.use(express.json());
app.use('/categories', require('./categories'));

beforeEach(() => sequelize.query.mockReset());

test('creates a category with nullable optional fields', async () => {
  sequelize.query.mockResolvedValueOnce([0, 1]);
  const response = await request(app).post('/categories').send({ name: 'Home & Kitchen' });
  expect(response.status).toBe(201);
  expect(sequelize.query.mock.calls[0][1].replacements).toMatchObject({
    name: 'Home & Kitchen', description: null, parentId: null, imageUrl: null, sortOrder: 0,
  });
});

test('rejects invalid and nested parent categories', async () => {
  sequelize.query.mockResolvedValueOnce([{ id: 'child', parent_id: 'root' }]);
  const response = await request(app).post('/categories').send({ name: 'New', parentId: 'child' });
  expect(response.status).toBe(400);
  expect(sequelize.query).toHaveBeenCalledTimes(1);
});

test('prevents moving a parent with children under another category', async () => {
  sequelize.query.mockResolvedValueOnce([{ id: 'parent', parent_id: null }]).mockResolvedValueOnce([{ total: 1 }]);
  const response = await request(app).put('/categories/root').send({ parentId: 'parent' });
  expect(response.status).toBe(400);
  expect(sequelize.query).toHaveBeenCalledTimes(2);
});

test('updates display order and status without changing the existing slug', async () => {
  sequelize.query.mockResolvedValueOnce([undefined, 1]);
  const response = await request(app).put('/categories/root').send({ isActive: false, sortOrder: 7 });
  expect(response.status).toBe(200);
  const [sql, options] = sequelize.query.mock.calls[0];
  expect(sql).not.toMatch(/slug =/);
  expect(options.replacements).toMatchObject({ isActive: false, sortOrder: 7 });
});
