const { getSectionProducts } = require('./homepageSections');

test('shows assigned products in admin order and omits unavailable products', async () => {
  const sequelize = { query: jest.fn().mockResolvedValue([{ id: 'b' }, { id: 'a' }]) };
  const products = await getSectionProducts(sequelize, { key: 'new_arrivals', productIds: ['a', 'missing', 'b'] });
  expect(products.map((product) => product.id)).toEqual(['a', 'b']);
  expect(sequelize.query.mock.calls[0][0]).toContain("p.status = 'approved'");
  expect(sequelize.query.mock.calls[0][0]).toContain('p.mrp');
  expect(sequelize.query.mock.calls[0][0]).toContain('p.brand_name');
  expect(sequelize.query.mock.calls[0][0]).toContain('LEAST(p.stock_quantity');
  expect(sequelize.query.mock.calls[0][0]).not.toContain('reseller_margin');
});

test.each([
  ['trending_products', 'p.is_trending = 1 OR p.views_count > 0'],
  ['best_sellers', 'p.sales_count > 0'],
])('uses recorded activity for automatic %s products', async (key, condition) => {
  const sequelize = { query: jest.fn().mockResolvedValue([]) };
  await getSectionProducts(sequelize, { key, productIds: [] });
  expect(sequelize.query.mock.calls[0][0]).toContain(condition);
});

test('automatically selects collection products from the category and its children', async () => {
  const sequelize = { query: jest.fn().mockResolvedValue([]) };
  await getSectionProducts(sequelize, { key: 'fashion_collection', productIds: [], categorySlug: 'fashion' });
  expect(sequelize.query.mock.calls[0][0]).toContain('category_parent.slug = :categorySlug');
  expect(sequelize.query.mock.calls[0][1].replacements.categorySlug).toBe('fashion');
});
