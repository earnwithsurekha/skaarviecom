jest.mock('../../models', () => ({
  sequelize: { query: jest.fn(), QueryTypes: { SELECT: 'SELECT' } },
}));

const express = require('express');
const request = require('supertest');
const { sequelize } = require('../../models');
const app = express();
app.use((req, res, next) => { req.user = { id: 'reseller-1' }; next(); });
app.use('/products', require('./products'));

test('reseller product suggestions search names, SKU, brands and categories consistently', async () => {
  sequelize.query
    .mockResolvedValueOnce([{ id: 'p1', name: 'Cooker', reseller_margin: 10 }])
    .mockResolvedValueOnce([{ total: 1 }]);
  const response = await request(app).get('/products').query({ search: 'Kitchen' });
  expect(response.status).toBe(200);
  expect(response.body.data.products[0].name).toBe('Cooker');
  expect(response.body.data.pagination.total).toBe(1);
  for (const [sql, options] of sequelize.query.mock.calls) {
    expect(sql).toMatch(/p\.sku LIKE :search/);
    expect(sql).toMatch(/p\.brand_name LIKE :search/);
    expect(sql).toMatch(/m\.brand_name LIKE :search/);
    expect(sql).toMatch(/c\.name LIKE :search/);
    expect(options.replacements.search).toBe('%Kitchen%');
  }
});
