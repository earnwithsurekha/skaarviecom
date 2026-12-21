const express = require('express');
const request = require('supertest');

jest.mock('../models', () => ({
  sequelize: { query: jest.fn(), QueryTypes: { SELECT: 'SELECT' } },
}));

const { sequelize } = require('../models');
const app = express();
app.use('/api/public', require('./public'));

beforeEach(() => {
  sequelize.query.mockReset();
});

test('returns visible homepage sections in order and excludes hidden sections', async () => {
  sequelize.query
    .mockResolvedValueOnce([
      { section_key: 'shop_by_category', sort_order: 0, is_visible: 0 },
      { section_key: 'new_arrivals', sort_order: 1, is_visible: 1 },
      { section_key: 'promotional_banners', sort_order: 2, is_visible: 1 },
    ])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id: 'product-1', name: 'Cooker' }]);
  const response = await request(app).get('/api/public/homepage-sections');
  expect(response.status).toBe(200);
  expect(response.body.data.sections.map((section) => section.key)).toEqual(['new_arrivals', 'promotional_banners']);
  expect(response.body.data.sections[0].products).toEqual([{ id: 'product-1', name: 'Cooker' }]);
  expect(response.body.data.sections[0].selectionMode).toBe('automatic');
});

test('identifies admin-assigned collections so storefront curation preserves them', async () => {
  sequelize.query
    .mockResolvedValueOnce([{ section_key: 'new_arrivals', sort_order: 0, is_visible: 1 }])
    .mockResolvedValueOnce([{ section_key: 'new_arrivals', product_id: 'product-1', name: 'Cooker' }])
    .mockResolvedValueOnce([{ id: 'product-1', name: 'Cooker' }]);
  const response = await request(app).get('/api/public/homepage-sections');
  expect(response.status).toBe(200);
  expect(response.body.data.sections[0].selectionMode).toBe('assigned');
  expect(response.body.data.sections[0].products.map((product) => product.id)).toEqual(['product-1']);
});

test('brand and category searches use the same filters for results and pagination', async () => {
  sequelize.query
    .mockResolvedValueOnce([{ id: 'product-1', name: 'Cooker', brand_name: 'Example' }])
    .mockResolvedValueOnce([{ total: 1 }]);

  const response = await request(app).get('/api/public/products').query({
    search: 'Example',
    category: 'category-1',
  });

  expect(response.status).toBe(200);
  expect(response.body.data.products).toHaveLength(1);
  expect(response.body.data.pagination.totalProducts).toBe(1);
  expect(sequelize.query).toHaveBeenCalledTimes(2);
  expect(sequelize.query.mock.calls[0][0]).toContain('p.mrp');
  expect(sequelize.query.mock.calls[0][0]).toContain('LEAST(p.stock_quantity');
  expect(sequelize.query.mock.calls[0][0]).not.toContain('reseller_margin');
  for (const [sql, options] of sequelize.query.mock.calls) {
    expect(sql).toMatch(/p\.brand_name LIKE :search/);
    expect(sql).toMatch(/m\.brand_name LIKE :search/);
    expect(sql).toMatch(/c\.name LIKE :search/);
    expect(sql).toMatch(/LEFT JOIN manufacturers m/);
    expect(sql).toMatch(/LEFT JOIN categories c/);
    expect(sql).toMatch(/p\.category_id = :categoryId OR c\.parent_id = :categoryId/);
    expect(sql).toMatch(/c\.is_active = 1 AND \(c\.parent_id IS NULL OR category_parent\.is_active = 1\)/);
    expect(options.replacements).toMatchObject({ search: '%Example%', categoryId: 'category-1' });
  }
});

  test('applies combined catalog filters identically to results and count', async () => {
    sequelize.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 25 }]);
    const response = await request(app).get('/api/public/products').query({
      category: 'child', brand: 'Example', size: 'M', color: 'Red',
      minPrice: '50', maxPrice: '100', minRating: '4', minDiscount: '20',
      availability: 'in_stock', sort: 'rating', page: '2', limit: '10',
    });
    expect(response.status).toBe(200);
    expect(response.body.data.pagination).toEqual({ currentPage: 2, totalPages: 3, totalProducts: 25, limit: 10 });
    const [[productSql, productOptions], [countSql, countOptions]] = sequelize.query.mock.calls;
    expect(productSql.split('WHERE p.deleted_at')[1].split('ORDER BY (SELECT AVG')[0])
      .toContain(countSql.split('WHERE p.deleted_at')[1].trim());
    for (const [sql, options] of [[productSql, productOptions], [countSql, countOptions]]) {
      expect(sql).toContain("COALESCE(NULLIF(TRIM(p.brand_name), ''), NULLIF(TRIM(m.brand_name), '')) = :brand");
      expect(sql).toContain('p.selling_price >= :minPrice');
      expect(sql).toContain('p.selling_price <= :maxPrice');
      expect(sql).toContain("pr.status = 'approved') >= :minRating");
      expect(sql).toContain('p.mrp > p.selling_price AND p.selling_price > 0');
      expect(sql).toContain('>= :minDiscount');
      expect(sql).toMatch(/EXISTS \(SELECT 1 FROM product_variants pv_filter WHERE pv_filter\.product_id = p\.id AND TRIM\(pv_filter\.size_label\) = :size AND TRIM\(pv_filter\.color_name\) = :color AND pv_filter\.stock_quantity > 0\)/);
      expect(options.replacements).toMatchObject({ categoryId: 'child', brand: 'Example', size: 'M', color: 'Red', minPrice: 50, maxPrice: 100, minRating: 4, minDiscount: 20, limit: 10, offset: 10 });
    }
    expect(productSql).toMatch(/ORDER BY \(SELECT AVG\(pr\.rating\).+ IS NULL, \(SELECT AVG\(pr\.rating\).+ DESC, p\.created_at DESC, p\.id ASC/);
  });

  test.each([
    ['newest', /ORDER BY p\.created_at DESC, p\.id ASC/],
    ['price_low', /ORDER BY p\.selling_price IS NULL, p\.selling_price ASC, p\.id ASC/],
    ['price_high', /ORDER BY p\.selling_price IS NULL, p\.selling_price DESC, p\.id ASC/],
    ['popular', /ORDER BY p\.sales_count DESC, p\.views_count DESC, p\.created_at DESC, p\.id ASC/],
    ['rating', /ORDER BY \(SELECT AVG\(pr\.rating\)/],
  ])('uses a stable, server-side %s sort', async (sort, order) => {
    sequelize.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 0 }]);
    const response = await request(app).get('/api/public/products').query({ sort });
    expect(response.status).toBe(200);
    expect(sequelize.query.mock.calls[0][0]).toMatch(order);
  });

  test.each([
    { page: '0' }, { limit: '101' }, { page: '1.5' }, { sort: 'p.id' },
    { minPrice: '-1' }, { minPrice: '100', maxPrice: '10' },
    { minRating: '6' }, { minDiscount: '101' }, { availability: 'unknown' },
    { brand: ['one', 'two'] },
  ])('rejects invalid filters before querying: %o', async (query) => {
    const response = await request(app).get('/api/public/products').query(query);
    expect(response.status).toBe(400);
    expect(sequelize.query).not.toHaveBeenCalled();
  });

  test('filter options use only visible products and return distinct catalog values', async () => {
    sequelize.query.mockResolvedValueOnce([
      { kind: 'brand', value: 'Example' }, { kind: 'size', value: 'M' }, { kind: 'color', value: 'Red' },
    ]);
    const response = await request(app).get('/api/public/product-filters');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ brands: ['Example'], sizes: ['M'], colors: ['Red'] });
    const sql = sequelize.query.mock.calls[0][0];
    expect(sql.match(/p\.status = 'approved'/g)).toHaveLength(3);
    expect(sql.match(/category_parent\.is_active = 1/g)).toHaveLength(3);
    expect(sql).toContain('UNION');
  });

test('builds category navigation from active roots and children', async () => {
  sequelize.query.mockResolvedValueOnce([
    { id: 'root', name: 'Fashion', parentId: null },
    { id: 'child', name: 'Clothing', parentId: 'root' },
  ]);
  const response = await request(app).get('/api/public/categories');
  expect(response.status).toBe(200);
  expect(response.body.data.categories[0].children).toEqual([{ id: 'child', name: 'Clothing', parentId: 'root' }]);
  expect(sequelize.query.mock.calls[0][0]).toMatch(/c\.is_active = 1 AND \(c\.parent_id IS NULL OR parent\.is_active = 1\)/);
});

test('returns active scheduled homepage and promotional banners with responsive artwork and CTA', async () => {
  sequelize.query.mockResolvedValueOnce([{ id: 'banner', mobile_image_url: '/mobile.png', cta_text: 'Shop Now' }]);
  const response = await request(app).get('/api/public/banners');
  expect(response.status).toBe(200);
  expect(response.body.data.banners[0]).toMatchObject({ mobile_image_url: '/mobile.png', cta_text: 'Shop Now' });
  const [sql, options] = sequelize.query.mock.calls[0];
  expect(sql).toMatch(/mobile_image_url/);
  expect(sql).toMatch(/cta_text/);
  expect(sql).toMatch(/is_active = 1/);
  expect(sql).toMatch(/start_date IS NULL OR start_date <= NOW\(\)/);
  expect(sql).toMatch(/end_date IS NULL OR end_date >= NOW\(\)/);
  expect(options.replacements.bannerTypes).toEqual(['homepage', 'promotional']);
});
