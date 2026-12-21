jest.mock('../config/database', () => ({ query: jest.fn(), QueryTypes: { SELECT: 'SELECT' } }));
jest.mock('../models', () => ({ ManufacturerEarnings: {}, Product: {} }));

const database = require('../config/database');
const { getProductWiseEarnings } = require('./earningsService');

test('product earnings search uses bound name and SKU terms for results and totals', async () => {
  database.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 0 }]);
  await getProductWiseEarnings('m1', { search: "Rice'42" });
  for (const [sql, options] of database.query.mock.calls) {
    expect(sql).toContain('p.name LIKE :search OR p.sku LIKE :search');
    expect(sql).not.toContain("Rice'42");
    expect(options.replacements).toMatchObject({ manufacturerId: 'm1', search: "%Rice'42%" });
  }
});
