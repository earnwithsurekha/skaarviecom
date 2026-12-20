jest.mock('../../middleware/auth', () => ({
  authMiddleware: (req, res, next) => next(),
  adminOnly: (req, res, next) => next(),
}));
jest.mock('../../models', () => ({ sequelize: { query: jest.fn() } }));

const express = require('express');
const request = require('supertest');
const { sequelize } = require('../../models');
const app = express();
app.use('/analytics', require('./demand-analytics'));

test('analytics search binds name and SKU terms in both product queries', async () => {
  sequelize.query
    .mockResolvedValueOnce([[{}]])
    .mockResolvedValueOnce([[{ productName: 'Cooker' }]])
    .mockResolvedValueOnce([[{ total: 1 }]])
    .mockResolvedValueOnce([[{}]]);
  const response = await request(app).get('/analytics').query({ search: "Rice'42" });
  expect(response.status).toBe(200);
  for (const index of [1, 2]) {
    const [sql, options] = sequelize.query.mock.calls[index];
    expect(sql).toContain('p.name LIKE :search OR p.sku LIKE :search');
    expect(sql).not.toContain("Rice'42");
    expect(options.replacements.search).toBe("%Rice'42%");
  }
});
